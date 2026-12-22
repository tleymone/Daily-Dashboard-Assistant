import { formats, messages, type Language } from '../i18n'
import type { StandbyStyle } from '../preferences'
import { useNow } from '../useNow'
import { leaveTime, type DepartureFeed } from '../useDepartures'
import Calendar from './Calendar'
import Notes from './Notes'
import Weather from './Weather'
import './standby.css'

interface Props {
  departures: DepartureFeed
  language: Language
  style: StandbyStyle
  notes: boolean
  wake: (target: 'home' | 'notes') => void
}

export default function Standby({ departures, language, style, notes, wake }: Props) {
  const now = useNow()
  const { date, time } = formats[language]
  const hour = Number(time.format(now).split(':')[0])
  const period = hour >= 19 || hour < 6 ? 'night' : 'day'
  const text = messages[language]
  const { selected, data, failed, at } = departures
  const departure = selected && Date.parse(selected.time)
  const leave = selected && data && departure && departure > now ? leaveTime(selected, data) : null

  return (
    <div className={`ambient ${style} ${period}`}
      onKeyDown={event => { if (event.key === 'Escape') wake('home') }}>
      <div className="ambient-face">
        <button autoFocus className="wake" aria-label={text.wake} onClick={() => wake('home')} />
        <span>{date.format(now)}</span>
        <time dateTime={new Date(now).toISOString()}>{time.format(now)}</time>
        {selected && departure && leave !== null && (
          <span className={`ambient-trip ${leave <= now ? 'urgent' : ''}`}>
            <b>{leave <= now ? text.leaveNow : text.leaveAt(time.format(leave))}</b>
            <span>{text.trainAt(time.format(departure))} · {selected.destination}</span>
            {failed && at && <small>{text.lastDepartureUpdate(time.format(at))} ⚠</small>}
          </span>
        )}
        <Weather language={language} compact />
        <span className="ambient-status">
          <Calendar language={language} compact />
          {notes && <Notes language={language} compact openNotes={() => wake('notes')} />}
        </span>
      </div>
    </div>
  )
}
