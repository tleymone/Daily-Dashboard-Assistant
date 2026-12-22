import { createContext, useContext, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, Droplets, MapPin, RefreshCw, Sun, Sunrise, Sunset, Wind } from 'lucide-react'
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

interface Hour {
  time: string
  temperature: number
  precipitation_probability: number | null
  weather_code?: number | null
  is_day?: number | null
}

interface Forecast {
  humidity?: number | null
  days?: {
    date: string
    temperature_2m_min: number | null
    temperature_2m_max: number | null
    sunrise: string | null
    sunset: string | null
    uv_index_max: number | null
    weather_code: number | null
    precipitation_probability_max: number | null
  }[]
  city: string
  current_temp: number
  feels_like: number | null
  wind_speed: number | null
  weather_code: number
  is_day: number
  next_hours: Hour[]
  morning: Hour | null
  evening: Hour | null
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

const WeatherContext = createContext<ReturnType<typeof useFeed<Forecast>> | null>(null)

export function WeatherProvider({ children }: { children: ReactNode }) {
  const feed = useFeed('/api/weather', interval, 60 * 60 * 1000)
  return <WeatherContext.Provider value={feed}>{children}</WeatherContext.Provider>
}

export default function Weather({ language, compact }: { language: Language; compact?: boolean }) {
  const text = messages[language]
  const { number, dateTime, forecastDate, weekday, localHour } = formats[language]
  const { data, at, failed, busy, refresh } = useContext(WeatherContext)!
  const [label, icon] = condition(data?.weather_code ?? 100, data?.is_day === 1)
  const today = data?.days?.[0]
  const degrees = (value: number | null) => value == null ? '—' : `${number.format(Math.round(value))}°`
  if (compact) return <span className="ambient-weather">
    {data ? <>
      <img src={icon} alt="" />
      <strong>{degrees(data.current_temp)}</strong>
      <span>{text.conditions[label]}<br />{data.city}</span>
    </> : failed ? text.weatherUnavailable : text.loading}
  </span>
  // Open-Meteo returns Paris wall times without offsets. Preserve them on any device.
  const clock = (value: string) => localHour.format(new Date(`${value}Z`))
  const metrics = [
    [ArrowDown, text.low, today?.temperature_2m_min != null && degrees(today.temperature_2m_min)],
    [ArrowUp, text.high, today?.temperature_2m_max != null && degrees(today.temperature_2m_max)],
    [Sunrise, text.sunrise, today?.sunrise && clock(today.sunrise)],
    [Sunset, text.sunset, today?.sunset && clock(today.sunset)],
    [Droplets, text.humidity, data?.humidity != null && `${number.format(data.humidity)}%`],
    [Sun, text.uv, today?.uv_index_max != null && number.format(Math.round(today.uv_index_max))],
  ] as const
  return (
    <>
      <div className="heading">
        <h2>
          <MapPin />
          {data?.city || text.widgets.weather}
        </h2>
        <button title={text.refreshWeather} aria-label={text.refreshWeather} disabled={busy} onClick={refresh}>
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
          <div className="weather-metrics">
            {metrics.map(([Icon, name, value]) => value && (
              <div key={name}><Icon aria-hidden="true" />{name}<b>{value}</b></div>
            ))}
          </div>
          <div className="weather-periods">
            {([['morning', data.morning], ['evening', data.evening]] as const).map(([period, hour]) => {
              if (!hour) return null
              const [forecastLabel, forecastIcon] = condition(
                hour.weather_code ?? 100,
                hour.is_day == null ? period === 'morning' : hour.is_day === 1,
              )
              return (
                <div key={period} className="weather-period">
                  <img className="weather-icon" src={forecastIcon} alt={text.conditions[forecastLabel]} />
                  <span>
                    <b>{text[period]}</b>
                    <small>{forecastDate.format(new Date(`${hour.time.slice(0, 10)}T12:00:00Z`))} · {hour.time.slice(11, 16)}</small>
                    {hour.precipitation_probability != null && (
                      <small className="hourly-rain">
                        <Droplets aria-hidden="true" />
                        <span className="precipitation-label">{text.precipitation} : </span>
                        {number.format(hour.precipitation_probability)}%
                      </small>
                    )}
                  </span>
                  <b>{number.format(hour.temperature)}°</b>
                </div>
              )
            })}
          </div>
          <div className="hourly-heading">
            <h3>{text.hourlyForecast}</h3>
          </div>
          <div className="hourly" role="region" aria-label={text.hourlyForecast}>
            {data.next_hours?.map((hour) => (
              <div key={hour.time}>
                <time dateTime={hour.time}>
                  <small>{forecastDate.format(new Date(`${hour.time.slice(0, 10)}T12:00:00Z`))}</small>
                  {hour.time.slice(11, 16)}
                </time>
                <b>{number.format(Math.round(hour.temperature))}°</b>
                <small className="hourly-rain" aria-label={`${text.precipitation} : ${hour.precipitation_probability == null ? '—' : `${number.format(hour.precipitation_probability)}%`}`}>
                  <Droplets aria-hidden="true" />
                  {hour.precipitation_probability == null
                    ? '—'
                    : `${number.format(hour.precipitation_probability)}%`}
                </small>
              </div>
            ))}
          </div>
          {!!data.days?.length && (
            <div className="weather-week">
              <h3>{text.week}</h3>
              <div>
                {data.days.map(day => {
                  const [name, image] = condition(day.weather_code ?? 100, true)
                  const chance = day.precipitation_probability_max
                  return (
                    <div key={day.date}>
                      <time dateTime={day.date}>{weekday.format(new Date(day.date))}</time>
                      <img className="weather-icon" src={image} alt={text.conditions[name]} />
                      <span className="hourly-rain">
                        <Droplets aria-hidden="true" />
                        <span className="precipitation-label">{text.precipitation}</span>
                        {chance == null ? '—' : `${number.format(chance)}%`}
                      </span>
                      <span>{degrees(day.temperature_2m_min)} / <b>{degrees(day.temperature_2m_max)}</b></span>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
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
