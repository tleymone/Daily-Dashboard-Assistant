import { Clock3 } from 'lucide-react'
import { formats } from '../i18n'
import type { Language } from '../i18n'
import { useNow } from '../useNow'

export default function Clock({ language }: { language: Language }) {
  const now = useNow()
  const { date, clock } = formats[language]
  const [hours, minutes, seconds] = clock.format(now).split(':')

  return (
    <>
      <h2>
        <Clock3 /> Paris
      </h2>
      <time className="big" dateTime={new Date(now).toISOString()}>
        {hours}:{minutes}
        <span>:{seconds}</span>
      </time>
      <div className="date">{date.format(now)}</div>
    </>
  )
}
