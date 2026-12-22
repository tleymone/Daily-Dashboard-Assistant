import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { TouchEvent } from 'react'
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
import Weather from './components/Weather'
import { isLanguage, languageNames, messages } from './i18n'
import type { Language } from './i18n'
import { defaultPreferences, parsePreferences, rowOptions, standbyStyles, themes, usePreferences } from './preferences'

const themeIcons = { auto: Monitor, light: Sun, dark: Moon }
const pages = { home: House, weather: CloudSun, trains: TrainFront, calendar: CalendarDays, notes: StickyNote }
const pageOrder = ['home', 'weather', 'trains', 'calendar', 'notes'] as const

export default function App() {
  const [serverConfig, setServerConfig] = useState<Record<string, unknown>>({})
  const [prefs, save, reset] = usePreferences({
    ...defaultPreferences,
    ...parsePreferences({
      name: serverConfig.default_name,
      theme: serverConfig.default_theme,
      order: serverConfig.default_widget_order,
      hidden: serverConfig.default_hidden_widgets,
      rows: serverConfig.default_train_rows,
    }),
  })
  const [editing, setEditing] = useState(false)
  const [standby, setStandby] = useState(false)
  const departures = useDepartures()
  useEffect(() => {
    if (editing || standby) return
    const hub = matchMedia('(min-width: 960px) and (max-width: 1100px) and (min-height: 540px) and (max-height: 680px)')
    let timer: number
    function resetTimer() {
      clearTimeout(timer)
      if (hub.matches) {
        timer = window.setTimeout(() => {
          if (!document.activeElement?.matches('input, textarea, select')) setStandby(true)
        }, 300_000)
      }
    }
    const events = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'focusin', 'focusout', 'scroll']
    events.forEach(event => window.addEventListener(event, resetTimer, true))
    hub.addEventListener('change', resetTimer)
    resetTimer()
    return () => {
      clearTimeout(timer)
      events.forEach(event => window.removeEventListener(event, resetTimer, true))
      hub.removeEventListener('change', resetTimer)
    }
  }, [editing, standby])
  const [page, setPage] = useState<keyof typeof pages>('home')
  const grid = useRef<HTMLDivElement>(null)
  const previousPage = useRef(page)
  const swipeStart = useRef<{ x: number; y: number } | null>(null)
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
    const direction = pageOrder.indexOf(page) - pageOrder.indexOf(previousPage.current)
    previousPage.current = page
    if (!direction || !window.matchMedia('(prefers-reduced-motion: no-preference)').matches) return

    const animation = grid.current?.animate([
      { transform: `translateX(${Math.sign(direction) * 32}px)`, opacity: 0.45 },
      { transform: 'translateX(0)', opacity: 1 },
    ], { duration: 240, easing: 'cubic-bezier(.2,.75,.25,1)' })
    return () => animation?.cancel()
  }, [page])

  function startSwipe(event: TouchEvent) {
    swipeStart.current = null
    if (editing || event.touches.length !== 1) return
    if (event.target instanceof Element && event.target.closest('.hourly, button:not(.start-standby), input, select')) return

    const { clientX: x, clientY: y } = event.touches[0]
    swipeStart.current = { x, y }
  }

  function finishSwipe(event: TouchEvent) {
    const start = swipeStart.current
    swipeStart.current = null
    if (!start || event.touches.length) return

    const touch = event.changedTouches[0]
    const dx = touch.clientX - start.x
    const dy = touch.clientY - start.y
    if (Math.abs(dx) < 60 || Math.abs(dx) < 1.5 * Math.abs(dy)) return

    const next = navigation[navigation.indexOf(page) + (dx < 0 ? 1 : -1)]
    if (next) setPage(next)
  }

  return (
    <main data-theme={prefs.theme}>
      {standby && <Standby departures={departures} language={language} style={prefs.standbyStyle} notes={serverConfig.notes_enabled === true}
        wake={() => { openPage('home'); setStandby(false); window.scrollTo(0, 0) }} />}
      <div className="shell" hidden={standby}>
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
          <section className="settings" aria-label={text.widgetSettings}>
            <div>
          <div className="switch" role="group" aria-label={text.theme}>
            {themes.map((theme) => {
              const Icon = themeIcons[theme]
              const label = text.themes[theme]
              return (
                <button
                  key={theme}
                  title={label}
                  aria-label={label}
                  aria-pressed={prefs.theme === theme}
                  onClick={() => save({ theme })}
                >
                  <Icon />
                </button>
              )
            })}
          </div>
          <select
            aria-label={text.language}
            title={text.language}
            value={prefs.language ?? ''}
            onChange={(event) => {
              const value = event.target.value
              save({ language: isLanguage(value) ? value : null })
            }}
          >
            <option value="">{text.serverDefault}</option>
            <option value="en" lang="en">
              {languageNames.en}
            </option>
            <option value="fr" lang="fr">
              {languageNames.fr}
            </option>
          </select>
            </div>
            <div>
              <label>
                {text.standbyStyle}
                <select value={prefs.standbyStyle} onChange={event => {
                  save({ standbyStyle: standbyStyles[event.target.selectedIndex] })
                }}>
                  {standbyStyles.map(style => <option key={style} value={style}>{text.standbyStyles[style]}</option>)}
                </select>
              </label>
            </div>
            <h2>{text.home}</h2>
            {available.map((id, index) => (
              <div key={id}>
                <label>
                  <input
                    type="checkbox"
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
            <div>
              <label>
                {text.trainsPerDirection}
                <select
                  value={prefs.rows}
                  onChange={(event) => save({ rows: Number(event.target.value) })}
                >
                  {rowOptions.map((rows) => (
                    <option key={rows}>{rows}</option>
                  ))}
                </select>
              </label>
              <button onClick={reset}>
                {text.reset}
              </button>
            </div>
          </section>
        )}
        <div
          ref={grid}
          className={`grid ${page === 'home' ? 'overview' : 'detail'}`}
          onTouchStart={startSwipe}
          onTouchEnd={finishSwipe}
          onTouchCancel={() => { swipeStart.current = null }}
        >
          {page === 'home' && !visible.length && <button onClick={() => setEditing(true)}>{text.addWidgets}</button>}
          {(page === 'home' ? visible : [page]).map((id) => {
            if (standby) return null
            if (id === 'calendar') return <section key={id} className="agenda"><Calendar language={language} /></section>
            if (id === 'notes') return <Notes key={id} language={language}
              openNotes={page === 'home' ? () => openPage('notes') : undefined} />
            if (id === 'trains') return <Departures key={id} feed={departures} rows={page === 'home' ? homeRows : prefs.rows} language={language} />

            return (
              <section key={id} className={id}>
                {id === 'clock' && !editing && <button className="start-standby" aria-label={text.standby}
                  onClick={() => setStandby(true)} />}
                {id === 'weather' ? <Weather language={language} /> : <Clock language={language} openCalendar={() => setPage('calendar')} />}
              </section>
            )
          })}
        </div>
      </div>
    </main>
  )
}
