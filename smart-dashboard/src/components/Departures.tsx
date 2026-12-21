import { useState } from 'react'
import { ArrowUpRight, ArrowDownRight, HelpCircle, RefreshCw, X } from 'lucide-react'
import { formats, messages } from '../i18n'
import type { Language } from '../i18n'
import { useFeed } from '../useFeed'
import { useNow } from '../useNow'

const directions = ['north', 'south', 'unknown'] as const
type Direction = (typeof directions)[number]
interface Train {
  journey_id?: string | null
  travel_minutes?: number | null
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

function trainKey(train: Train) {
  return train.journey_id || `${train.time}/${train.destination}`
}

function leaveTime(train: Train, board: Board) {
  return Date.parse(train.time) - ((board.walk_minutes ?? 6) + (board.leave_buffer_minutes ?? 2)) * 60000
}

function Row({
  selected,
  onSelect,
  train,
  now,
  board,
  language,
}: {
  selected: boolean
  onSelect: () => void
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
  const leaveAt = leaveTime(train, board)
  const leaveIn = leaveAt - now
  const leaveLabel =
    leaveIn <= 0
      ? text.leaveNow
      : leaveIn <= 5 * 60000
        ? text.leaveBefore(time.format(leaveAt))
        : text.leaveAround(time.format(leaveAt))
  return (
    <li className={selected ? 'selected-train' : ''}>
      <button className="train-choice" aria-pressed={selected} onClick={onSelect}
        aria-label={`${text.trainAt(time.format(departureAt))} · ${train.destination}`}>
        <time dateTime={train.time}>{time.format(departureAt)}</time>
      </button>
      <div>
        {train.destination}
        {train.platform && <small>{text.platform(train.platform)}</small>}
        {status === 'delayed' && <small className="warning">{text.delayed}</small>}
        {train.travel_minutes != null && (
          <small className="travel-time">
            {text.travel(train.direction === 'north' ? 'Denfert-Rochereau' : 'Massy–Palaiseau', train.travel_minutes)}
          </small>
        )}
      </div>
      <strong
        className={`leave ${leaveIn <= 0 ? 'leave-now' : leaveIn <= 5 * 60000 ? 'leave-soon' : 'leave-ready'}`}
      >
        <small>{leaveLabel}</small>
        {remaining < 60000 ? text.imminent : `${Math.floor(remaining / 60000)} min`}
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
  const [selection, select] = useState<string | null>(null)
  const selected = upcoming.find((train) => trainKey(train) === selection)
  const leave = selected && data ? leaveTime(selected, data) : null
  const trainTime = selected && time.format(Date.parse(selected.time))
  return (
    <section className="board">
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
            : upcoming.length ? '' : text.noRerDepartures}
        {failed && at && ` · ${text.lastDepartureUpdate(time.format(at))}`}
        {upcoming.length > 0 && (
          selected && trainTime && leave !== null ? (
            <button className="trip-plan" onClick={() => select(null)} title={text.clearTrain}>
              {leave <= now ? `${text.leaveNow} · ${text.trainAt(trainTime)}` : text.plan(time.format(leave), trainTime)}
              <X aria-label={text.clearTrain} />
            </button>
          ) : (
            <span className="trip-hint">{text.chooseTrain}</span>
          )
        )}
        {!failed && at && upcoming.length > 0 && (
          <small>{text.updated(time.format(at))} · {text.walkTime(data?.walk_minutes ?? 6)}</small>
        )}
      </p>
      {data && upcoming.length > 0 && (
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
                        key={trainKey(train)}
                        selected={selected === train}
                        onSelect={() => select(selected === train ? null : trainKey(train))}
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
