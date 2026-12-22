import { ArrowUpRight, ArrowDownRight, HelpCircle, RefreshCw, X } from 'lucide-react'
import { formats, messages } from '../i18n'
import type { Language } from '../i18n'
import { directions, leaveTime, trainKey, type Board, type DepartureFeed, type Train } from '../useDepartures'
import { useNow } from '../useNow'

function Row({
  extra,
  selected,
  onSelect,
  train,
  now,
  board,
  language,
}: {
  extra: boolean
  selected: boolean
  onSelect: () => void
  train: Train
  now: number
  board: Board
  language: Language
}) {
  const text = messages[language]
  const { time, number } = formats[language]
  const departureAt = Date.parse(train.time)
  const remaining = departureAt - now
  const tooClose = remaining < (board.walk_minutes ?? 6) * 60000
  const cdg2 = /(?:charles de gaulle|ch\.? de gaulle|cdg)\s*2\b/i.test(train.destination)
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
    <li className={`${selected ? 'selected-train' : ''} ${extra ? 'extra-train' : ''} ${tooClose ? 'too-close' : ''}`}>
      <button className="train-choice" aria-pressed={selected} onClick={onSelect}
        aria-label={`${text.trainAt(time.format(departureAt))} · ${train.destination}`}>
        <time dateTime={train.time}>{time.format(departureAt)}</time>
      </button>
      <div>
        <span className="destination">
          {cdg2 ? <><span className="full-destination">{train.destination}</span><span className="compact-destination">CDG 2</span></> : train.destination}
        </span>
        {train.platform && <small>{text.platform(train.platform)}</small>}
        {status === 'delayed' && <small className="warning">{text.delayed}</small>}
        {train.travel_minutes != null && (
          <small className="travel-time">
            <span>{text.travel(train.direction === 'north' ? 'Denfert-Rochereau' : 'Massy–Palaiseau', train.travel_minutes)}</span>
            <span className="compact-duration">{number.format(train.travel_minutes)} min</span>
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

export default function Departures({ rows, language, feed }: { rows?: number; language: Language; feed: DepartureFeed }) {
  const text = messages[language]
  const { time } = formats[language]
  const now = useNow()
  const { data, at, failed, busy, refresh, select, selected } = feed
  const upcoming = data?.departures.filter((t) => Date.parse(t.time) > now) ?? []
  const leave = selected && data && upcoming.includes(selected) ? leaveTime(selected, data) : null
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
            const trains = upcoming.filter((t) => (t.direction ?? 'unknown') === dir)
            const walkingCutoff = now + (data.walk_minutes ?? 6) * 60000
            const extraRows = rows ? Math.min(3, trains.filter(t => Date.parse(t.time) < walkingCutoff).length) : 0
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
                    {(rows ? trains.slice(0, rows + extraRows) : trains).map((train, index) => (
                      <Row
                        extra={rows !== undefined && index >= rows}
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
