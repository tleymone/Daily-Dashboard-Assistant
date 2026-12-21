import { formats, nameDayDate } from '../i18n'
import Calendar from './Calendar'
import type { Language } from '../i18n'
import { frenchNameDays } from '../frenchNameDays'
import { useNow } from '../useNow'

export default function Clock({ language, openCalendar }: { language: Language; openCalendar: () => void }) {
  const now = useNow()
  const { date, clock } = formats[language]
  const [hours, minutes, seconds] = clock.format(now).split(':')

  return (
    <>
      <time className="clock-time" dateTime={new Date(now).toISOString()}>
        {hours}:{minutes}
        <span>:{seconds}</span>
      </time>
      <div className={Number(hours) >= 19 || Number(hours) < 6 ? 'night' : 'day'}>
        <div className="date">{date.format(now)}</div>
        <div className="name-day">{frenchNameDays[nameDayDate.format(now)]}</div>
      </div>
      <Calendar language={language} openCalendar={openCalendar} />
    </>
  )
}
