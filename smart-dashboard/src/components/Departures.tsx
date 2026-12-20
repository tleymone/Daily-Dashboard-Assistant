import { ArrowUpRight, ArrowDownRight, HelpCircle, RefreshCw } from 'lucide-react'
import { formats, messages } from '../i18n'
import type { Language } from '../i18n'
import { useFeed } from '../useFeed'
import { useNow } from '../useNow'

const directions = ['north', 'south', 'unknown'] as const
type Direction = (typeof directions)[number]
interface Train {
  destination: string
  direction: Direction
  status: string | null
  time: string
  platform?: string | null
}
interface Board {
  station: string
  walk_minutes?: number
  leave_buffer_minutes?: number
  departures: Train[]
}
function nextRefresh({ departures }: Board) {
  const now = Date.now()
  const first = departures.find((t) => Date.parse(t.time) > now)
  if (!first) return 60000
  const wait = Date.parse(first.time) - now
  const interval = wait <= 120000 ? 30000 : wait <= 600000 ? 60000 : 120000
  return Math.min(wait + 1000, interval)
}

function Row({
  train,
  now,
  board,
  language,
}: {
  train: Train
  now: number
  board: Board
  language: Language
}) {
  const text = messages[language]
  const { time } = formats[language]
  const departureAt = Date.parse(train.time)
  const remaining = departureAt - now
  const status = train.status?.toLowerCase()
  const cancelled =
    status === 'cancelled' ||
    status === 'canceled' ||
    status === 'supprimé' ||
    status === 'supprime'
  const walkMinutes = board.walk_minutes ?? 6
  const leaveAt = departureAt - (walkMinutes + (board.leave_buffer_minutes ?? 2)) * 60000
  const leaveIn = leaveAt - now
  const leaveLabel =
    leaveIn <= 0
      ? text.leaveNow
      : leaveIn <= 5 * 60000
        ? text.leaveBefore(time.format(leaveAt))
        : text.leaveAround(time.format(leaveAt))
  return (
    <li className={cancelled ? 'cancelled' : undefined}>
      <time dateTime={train.time}>{time.format(departureAt)}</time>
      <div>
        {train.destination}
        {train.platform && <small>{text.platform(train.platform)}</small>}
        {status === 'delayed' && <small className="warning">{text.delayed}</small>}
      </div>
      <strong
        className={`leave ${leaveIn <= 0 ? 'leave-now' : leaveIn <= 5 * 60000 ? 'leave-soon' : 'leave-ready'}`}
        title={text.walkTime(walkMinutes)}
      >
        {!cancelled && <small>{leaveLabel}</small>}
        {cancelled
          ? text.cancelled
          : remaining < 60000
            ? text.imminent
            : `${Math.floor(remaining / 60000)} min`}
      </strong>
    </li>
  )
}

export default function Departures({ rows, language }: { rows: number; language: Language }) {
  const text = messages[language]
  const { time } = formats[language]
  const now = useNow()
  const { data, at, failed, busy, refresh } = useFeed('/api/next_departures', nextRefresh)
  const upcoming = data?.departures.filter((t) => Date.parse(t.time) > now) ?? []
  return (
    <section className="wide board">
      <div className="heading">
        <b className="line">B</b>
        <div>
          <h2>{text.departures}</h2>
          <h3>{data?.station || 'RER B'}</h3>
        </div>
        <button title={text.refreshDepartures} disabled={busy} onClick={refresh}>
          <RefreshCw />
        </button>
      </div>
      <p role="status" className={failed ? 'warning' : ''}>
        {failed
          ? text.departuresUnavailable
          : !at
            ? text.loading
            : ''}
        {at &&
          (failed ? ` · ${text.lastDepartureUpdate(time.format(at))}` : text.updated(time.format(at)))}
      </p>
      {data && (
        <div className="directions">
          {directions.map((dir) => {
            const trains = upcoming.filter((t) => (t.direction ?? 'unknown') === dir).slice(0, rows)
            if (dir === 'unknown' && !trains.length) return null
            const Icon =
              dir === 'north' ? ArrowUpRight : dir === 'south' ? ArrowDownRight : HelpCircle
            return (
              <article key={dir} className={dir}>
                <h4>
                  <Icon />
                  {text.directions[dir]}
                </h4>
                {trains.length ? (
                  <ul>
                    {trains.map((train) => (
                      <Row
                        key={`${train.time}/${train.destination}`}
                        train={train}
                        now={now}
                        board={data}
                        language={language}
                      />
                    ))}
                  </ul>
                ) : (
                  <p>{text.noDepartures}</p>
                )}
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
