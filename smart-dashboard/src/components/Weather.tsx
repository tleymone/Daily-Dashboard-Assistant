import { MapPin, RefreshCw, Wind } from 'lucide-react'
import { formats, messages } from '../i18n'
import type { Language, Messages } from '../i18n'
import { useFeed } from '../useFeed'
import clearDay from '@meteocons/svg/monochrome/clear-day.svg'
import clearNight from '@meteocons/svg/monochrome/clear-night.svg'
import cloudy from '@meteocons/svg/monochrome/overcast.svg'
import partlyDay from '@meteocons/svg/monochrome/partly-cloudy-day.svg'
import partlyNight from '@meteocons/svg/monochrome/partly-cloudy-night.svg'
import fog from '@meteocons/svg/monochrome/fog.svg'
import drizzle from '@meteocons/svg/monochrome/drizzle.svg'
import rain from '@meteocons/svg/monochrome/rain.svg'
import snow from '@meteocons/svg/monochrome/snow.svg'
import thunderstorm from '@meteocons/svg/monochrome/thunderstorms.svg'
import showers from '@meteocons/svg/monochrome/overcast-rain.svg'

interface Forecast {
  city: string
  current_temp: number
  feels_like: number | null
  wind_speed: number | null
  weather_code: number
  is_day: number
  next_hours: { time: string; temperature: number; precipitation_probability: number | null }[]
}
function interval(data: Forecast) {
  if (!Number.isFinite(data.current_temp) || !Number.isFinite(data.weather_code)) {
    throw new Error('Invalid weather forecast')
  }
  return 1200000
}

function condition(code: number, day: boolean): [keyof Messages['conditions'], string] {
  if (code === 0) return ['clear', day ? clearDay : clearNight]
  if (code <= 2)
    return [code === 1 ? 'mostlyClear' : 'partlyCloudy', day ? partlyDay : partlyNight]
  if (code === 3) return ['overcast', cloudy]
  if ([45, 48].includes(code)) return ['fog', fog]
  if (code >= 51 && code <= 57) return ['drizzle', drizzle]
  if (code >= 61 && code <= 67) return ['rain', rain]
  if (code >= 80 && code <= 82) return ['showers', showers]
  if ((code >= 71 && code <= 77) || [85, 86].includes(code)) return ['snow', snow]
  if ([95, 96, 99].includes(code)) return ['thunderstorm', thunderstorm]
  return ['unknown', cloudy]
}

export default function Weather({ language }: { language: Language }) {
  const text = messages[language]
  const { number, dateTime } = formats[language]
  const { data, at, failed, busy, refresh } = useFeed('/api/weather', interval, 60 * 60 * 1000)
  const [label, icon] = condition(data?.weather_code ?? 100, data?.is_day === 1)
  return (
    <>
      <div className="heading">
        <h2>
          <MapPin />
          {data?.city || text.widgets.weather}
        </h2>
        <button title={text.refreshWeather} disabled={busy} onClick={refresh}>
          <RefreshCw />
        </button>
      </div>
      {data && (
        <>
          <div className="big">
            {number.format(data.current_temp)}°<span>C</span>
            <img className="weather-icon" src={icon} alt="" />
          </div>
          <div className="weather-condition">
            {text.conditions[label]}
            {data.feels_like !== null && <span>{text.feelsLike(number.format(data.feels_like))}</span>}
            {data.wind_speed !== null && (
              <span>
                <Wind /> {Math.round(data.wind_speed)} km/h
              </span>
            )}
          </div>
          <div className="hourly" aria-label={text.hourlyForecast}>
            {data.next_hours?.map((hour) => (
              <div key={hour.time}>
                <time dateTime={hour.time}>{hour.time.slice(11, 16)}</time>
                <b>{Math.round(hour.temperature)}°</b>
                <small>
                  {hour.precipitation_probability == null
                    ? '—'
                    : `${hour.precipitation_probability}%`}
                </small>
              </div>
            ))}
          </div>
        </>
      )}
      {failed ? (
        <p className="warning" role="status">
          {text.weatherUnavailable}
          {at && ` · ${text.lastWeatherUpdate(dateTime.format(at))}`}
        </p>
      ) : (
        !data && <p>{text.loading}</p>
      )}
    </>
  )
}
