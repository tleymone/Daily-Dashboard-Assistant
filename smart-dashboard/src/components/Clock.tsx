import { formats, messages, nameDayDate } from '../i18n'
import type { Language } from '../i18n'
import { frenchNameDays } from '../frenchNameDays'
import { useNow } from '../useNow'

export default function Clock({ language, name }: { language: Language; name: string }) {
  const now = useNow()
  const { date, clock } = formats[language]
  const [hours, minutes, seconds] = clock.format(now).split(':')

  return (
    <>
      <div className={Number(hours) >= 19 || Number(hours) < 6 ? 'night' : 'day'}>
        <h1>{messages[language].greeting(Number(hours))}{name && ` ${name}`} !</h1>
        <div className="date">{date.format(now)}</div>
        <div className="date">{messages[language].nameDay(frenchNameDays[nameDayDate.format(now)])}</div>
      </div>
      <time className="clock-time" dateTime={new Date(now).toISOString()}>
        {hours}:{minutes}
        <span>:{seconds}</span>
      </time>
    </>
  )
}
