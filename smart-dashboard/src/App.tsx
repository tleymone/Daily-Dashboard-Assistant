import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  CalendarDays,
  Check,
  House,
  CloudSun,
  TrainFront,
  Monitor,
  Moon,
  SlidersHorizontal,
  StickyNote,
  Sun,
} from 'lucide-react'
import Clock from './components/Clock'
import Standby from './components/Standby'
import Calendar from './components/Calendar'
import Notes from './components/Notes'
import Departures from './components/Departures'
import { useDepartures } from './useDepartures'
import Weather, { WeatherProvider } from './components/Weather'
import { isLanguage, languageNames, messages } from './i18n'
import type { Language } from './i18n'
import { defaultPreferences, parsePreferences, standbyStyles, themes, usePreferences } from './preferences'

const themeIcons = { auto: Monitor, light: Sun, dark: Moon }
const pages = { home: House, weather: CloudSun, trains: TrainFront, calendar: CalendarDays, notes: StickyNote }
const pageOrder = ['home', 'weather', 'trains', 'calendar', 'notes'] as const
const hubLayout = '(min-width: 960px) and (max-width: 1100px) and (min-height: 540px) and (max-height: 680px)'

export default function App() {
  const [serverConfig, setServerConfig] = useState<Record<string, unknown>>({})
  const [prefs, save, reset] = usePreferences({
    ...defaultPreferences,
    ...parsePreferences({
      name: serverConfig.default_name,
      theme: serverConfig.default_theme,
      order: serverConfig.default_widget_order,
      hidden: serverConfig.default_hidden_widgets,
    }),
  })
  const [editing, setEditing] = useState(false)
  const [standby, setStandby] = useState(false)
  const departures = useDepartures()
  useEffect(() => {
    if (editing || standby) return
    const hub = matchMedia(hubLayout)
    const idleDelay = 300_000
    let deadline = 0
    let timer: number | undefined
    function checkIdle() {
      const remaining = deadline - Date.now()
      if (remaining > 0) {
        timer = window.setTimeout(checkIdle, remaining)
        return
      }
      timer = undefined
      if (hub.matches && !document.activeElement?.matches('input, textarea, select')) setStandby(true)
    }
    function resetTimer() {
      if (!hub.matches) return
      // Keep one timeout alive throughout a gesture.
      deadline = Date.now() + idleDelay
      timer ??= window.setTimeout(checkIdle, idleDelay)
    }
    const events = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'focusin', 'focusout', 'scroll']
    events.forEach(event => window.addEventListener(event, resetTimer, { capture: true, passive: true }))
    hub.addEventListener('change', resetTimer)
    resetTimer()
    return () => {
      clearTimeout(timer)
      events.forEach(event => window.removeEventListener(event, resetTimer, true))
      hub.removeEventListener('change', resetTimer)
    }
  }, [editing, standby])
  const [page, setPage] = useState<keyof typeof pages>('home')
  const pager = useRef<HTMLDivElement>(null)
  const defaultLanguage: Language = isLanguage(serverConfig.default_language) ? serverConfig.default_language : 'fr'
  const { home_train_rows: configuredHomeRows } = serverConfig
  const homeRows = typeof configuredHomeRows === 'number' && Number.isInteger(configuredHomeRows) &&
    configuredHomeRows >= 1 && configuredHomeRows <= 6 ? configuredHomeRows : 3
  const language = prefs.language ?? defaultLanguage
  const text = messages[language]
  const available = prefs.order.filter((id) => id !== 'notes' || serverConfig.notes_enabled === true)
  const visible = available.filter((id) => !prefs.hidden.includes(id))
  const navigation = pageOrder.filter((id) => id !== 'notes' || serverConfig.notes_enabled === true)

  function openPage(id: keyof typeof pages) {
    const element = pager.current
    if (element && !editing && !standby) {
      element.scrollTo({
        left: pageOrder.indexOf(id) * element.clientWidth,
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      })
      return
    }
    setPage(id)
    setEditing(false)
  }

  useEffect(() => {
    const controller = new AbortController()
    async function loadConfig() {
      try {
        const response = await fetch('/api/config', { signal: controller.signal, cache: 'no-store' })
        if (!response.ok) return
        const config: unknown = await response.json()
        if (!controller.signal.aborted && config && typeof config === 'object') {
          setServerConfig(config as Record<string, unknown>)
        }
      } catch {
        // Keep the built-in default when the server configuration is unavailable.
      }
    }
    void loadConfig()
    return () => controller.abort()
  }, [])

  useEffect(() => {
    document.documentElement.lang = language
    document.title = `${text.title} · RER B`
  }, [language, text.title])

  function move(index: number, step: number) {
    const order = [...prefs.order]
    const current = available[index]
    const neighbor = available[index + step]
    order[prefs.order.indexOf(current)] = neighbor
    order[prefs.order.indexOf(neighbor)] = current
    save({ order })
  }

  useLayoutEffect(() => {
    const element = pager.current
    if (!element || editing || standby) return
    element.scrollLeft = element.querySelector<HTMLElement>('.panel:not([inert])')?.offsetLeft ?? 0
  }, [editing, standby])

  function renderPage(target: keyof typeof pages) {
    const home = target === 'home'
    if (home && !visible.length) return <button onClick={() => setEditing(true)}>{text.addWidgets}</button>

    return (target === 'home' ? visible : [target]).map(id => {
      if (id === 'calendar') return <section key={id} className="agenda"><Calendar language={language} /></section>
      if (id === 'notes') {
        // Keep one notes session mounted, ready before swiping in from either side.
        const nearNotes = page === 'calendar' || page === 'notes'
        if (home === nearNotes) return null
        return <Notes key={id} language={language} openNotes={home ? () => openPage('notes') : undefined} />
      }
      if (id === 'trains') return <Departures key={id} feed={departures} rows={home ? homeRows : undefined} language={language} />

      return (
        <section key={id} className={id}>
          {id === 'clock' && <button className="start-standby" aria-label={text.standby}
            onClick={() => setStandby(true)} />}
          {id === 'weather' ? <Weather language={language} /> : <Clock language={language} openCalendar={() => openPage('calendar')} />}
        </section>
      )
    })
  }

  return (
    <WeatherProvider>
    <main data-theme={prefs.theme}>
      {standby && <Standby departures={departures} language={language} style={prefs.standbyStyle} notes={serverConfig.notes_enabled === true}
        wake={target => { openPage(target); setStandby(false); window.scrollTo(0, 0) }} />}
      <div className="shell" hidden={standby} ref={pager}
        onScroll={({ currentTarget }) => {
          if (editing || standby || !currentTarget.clientWidth) return
          const next = navigation[Math.round(currentTarget.scrollLeft / currentTarget.clientWidth)]
          if (next && next !== page) setPage(next)
        }}>
        <header>
          <nav aria-label={text.title}>
            {navigation.map((id) => {
              const Icon = pages[id]
              return (
                <button key={id} aria-current={page === id ? 'page' : undefined}
                  onClick={() => openPage(id)}>
                  <Icon />{id === 'home' ? text.home : id === 'calendar' ? text.calendar : text.widgets[id]}
                </button>
              )
            })}
          </nav>
          <button className="edit" aria-expanded={editing} aria-label={editing ? text.done : text.edit}
            onClick={() => setEditing(!editing)}>
            {editing ? <Check /> : <SlidersHorizontal />}
            <span>{editing ? text.done : text.edit}</span>
          </button>
        </header>
        {editing && (
          <div className="settings">
            <section>
              <h2>{text.theme}</h2>
              <div className="choices" role="group" aria-label={text.theme}>
                {themes.map(theme => {
                  const Icon = themeIcons[theme]
                  return <button key={theme} aria-pressed={prefs.theme === theme}
                    onClick={() => save({ theme })}><Icon />{text.themes[theme]}</button>
                })}
              </div>
              <h2>{text.standbyStyle}</h2>
              <div className="choices" role="group" aria-label={text.standbyStyle}>
                {standbyStyles.map(standbyStyle => (
                  <button key={standbyStyle} aria-pressed={prefs.standbyStyle === standbyStyle}
                    onClick={() => save({ standbyStyle })}>{text.standbyStyles[standbyStyle]}</button>
                ))}
              </div>
              <h2>{text.language}</h2>
              <div className="choices" role="group" aria-label={text.language}>
                {([null, 'fr', 'en'] as const).map(language => (
                  <button key={language ?? 'default'} lang={language ?? undefined}
                    aria-pressed={prefs.language === language} onClick={() => save({ language })}>
                    {language ? languageNames[language] : text.serverDefault}
                  </button>
                ))}
              </div>
            </section>
            <section>
            <h2>{text.widgetSettings}</h2>
            {available.map((id, index) => (
              <div className="widget-option" key={id}>
                <label>
                  <input
                    type="checkbox"
                    role="switch"
                    checked={!prefs.hidden.includes(id)}
                    onChange={(event) =>
                      save({
                        hidden: event.target.checked
                          ? prefs.hidden.filter((widget) => widget !== id)
                          : [...prefs.hidden, id],
                      })
                    }
                  />
                  {text.widgets[id]}
                </label>
                <button
                  title={text.moveUp(text.widgets[id])}
                  disabled={index === 0}
                  onClick={() => move(index, -1)}
                >
                  <ArrowUp />
                </button>
                <button
                  title={text.moveDown(text.widgets[id])}
                  disabled={index === available.length - 1}
                  onClick={() => move(index, 1)}
                >
                  <ArrowDown />
                </button>
              </div>
            ))}
            <button className="reset" onClick={reset}>{text.reset}</button>
            </section>
          </div>
        )}
        {!editing && !standby && <div className="panels">
          {navigation.map(target => (
            <div key={target} className="panel" inert={target !== page}>
              <div className={`grid ${target === 'home' ? 'overview' : 'detail'}`}>
                {renderPage(target)}
              </div>
            </div>
          ))}
        </div>}
      </div>
    </main>
    </WeatherProvider>
  )
}
