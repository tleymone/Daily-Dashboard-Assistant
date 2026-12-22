import { useMemo } from 'react'
import { CalendarDays, Lock } from 'lucide-react'
import { useDisplayKey } from '../useDisplayKey'
import { formats, messages, parisDay } from '../i18n'
import type { Language } from '../i18n'
import { useFeed } from '../useFeed'
import { useNow } from '../useNow'

type Event = { title: string; start: string; end: string; all_day: boolean; source: number }
type Source = { name: string; account: string; status: number }
type Agenda = { enabled: boolean; incomplete: boolean; events: Event[]; sources: Source[] }
const color = (index: number) => `hsl(${(index * 137 + 210) % 360} 58% 49%)`
const refreshInterval = () => 60_000

function occursOn(event: Event, day: string) {
  // The server returns Paris timestamps. An event ending at midnight excludes that day.
  return event.start.slice(0, 10) <= day &&
    (event.start.startsWith(day) || event.end.slice(0, 19) > `${day}T00:00:00`)
}

type Props = { language: Language; openCalendar?: () => void; compact?: boolean }

export default function Calendar({ language, openCalendar, compact }: Props) {
  const [key, changeKey] = useDisplayKey('calendar')
  if (compact) return key ? <Events language={language} token={key} compact /> : null
  const text = messages[language]
  if (openCalendar) return key ? <Events language={language} token={key} openCalendar={openCalendar} /> : null
  return <>
    <div className="heading">
      <h1>{text.calendar}</h1>
      {key && <button title={text.notes.lock} aria-label={text.notes.lock} onClick={() => changeKey('')}><Lock /></button>}
    </div>
    {key ? <Events language={language} token={key} /> : (
      <form onSubmit={event => {
        event.preventDefault()
        changeKey(String(new FormData(event.currentTarget).get('token') ?? '').trim())
      }}>
        <input type="password" name="token" required placeholder={text.notes.key} aria-label={text.notes.key} />
        <button>{text.notes.unlock}</button>
      </form>
    )}
  </>
}

function Events({ language, openCalendar, token, compact }: Props & { token: string }) {
  const headers = useMemo(() => ({ 'X-Calendar-Key': token }), [token])
  const { data, failed } = useFeed<Agenda>('/api/calendar', refreshInterval, 0, headers)
  const now = useNow()
  const today = parisDay.format(now)
  const text = messages[language]
  const { date, time, number } = formats[language]
  if (compact) {
    const next = data?.enabled && data.events.find(event => occursOn(event, today) && Date.parse(event.end) > now)
    return next ? <span><CalendarDays />{text.calendar} · {next.all_day ? text.allDay :
      Date.parse(next.start) <= now ? text.ongoing : time.format(Date.parse(next.start))}</span> : null
  }
  if (!data?.enabled) {
    if (openCalendar) return null
    return <p>{failed ? text.calendarError : data ? text.setupCalendar : text.loading}</p>
  }

  function row(event: Event, day: string, index: number) {
    const start = event.start.startsWith(day) ? time.format(Date.parse(event.start)) : text.ongoing
    const end = !openCalendar && event.end.startsWith(day) && event.start !== event.end
      ? ` – ${time.format(Date.parse(event.end))}` : ''
    return <span className="event" key={index}>
      <i style={{ backgroundColor: color(event.source) }} />
      <strong>{event.all_day ? text.allDay : start + end}</strong>
      <span>{event.title || text.untitled}</span>
    </span>
  }

  if (openCalendar) {
    const events = data.events.filter(event => occursOn(event, today))
    return <button className="summary" onClick={openCalendar}>
      {events.slice(0, 2).map((event, i) => row(event, today, i))}
      {events.length > 2 && <strong>+{number.format(events.length - 2)}</strong>}
      {!events.length && !data.incomplete && text.emptyDay}
      {data.incomplete && <small> · {text.calendar} ⚠</small>}
    </button>
  }

  return <>
    <div className="legend">
      {data.sources.map(({ name, account, status }, i) => (
        <span className="event" key={i}>
          <i style={{ backgroundColor: color(i) }} />
          <span>{name || `${text.calendar} ${number.format(i + 1)}`}
            {account && <small> · {account}</small>}
            {status !== 200 && <small> · {text.unavailable}{status ? ` (HTTP ${status})` : ''}</small>}
          </span>
        </span>
      ))}
    </div>
    {Array.from({ length: 7 }, (_, offset) => {
      const noon = Date.parse(`${today}T12:00Z`) + offset * 86400000
      const day = parisDay.format(noon)
      const events = data.events.filter(event => occursOn(event, day))
      return <div className="agenda-day" key={day}>
        <h2 className="date">{date.format(noon)}</h2>
        <div>{events.length ? events.map((event, i) => row(event, day, i)) : text.emptyDay}</div>
      </div>
    })}
  </>
}
