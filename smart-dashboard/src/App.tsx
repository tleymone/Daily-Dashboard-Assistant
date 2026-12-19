import { useEffect, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Check,
  LayoutGrid,
  Monitor,
  Moon,
  SlidersHorizontal,
  Sun,
} from 'lucide-react'
import Clock from './components/Clock'
import Departures from './components/Departures'
import Weather from './components/Weather'
import { isLanguage, languageNames, messages } from './i18n'
import type { Language } from './i18n'
import { defaultPreferences, rowOptions, themes, usePreferences } from './preferences'

const themeIcons = { auto: Monitor, light: Sun, dark: Moon }

export default function App() {
  const [prefs, save] = usePreferences()
  const [editing, setEditing] = useState(false)
  const [defaultLanguage, setDefaultLanguage] = useState<Language>('fr')
  const language = prefs.language ?? defaultLanguage
  const text = messages[language]
  const visible = prefs.order.filter((id) => !prefs.hidden.includes(id))

  useEffect(() => {
    const controller = new AbortController()
    async function loadConfig() {
      try {
        const response = await fetch('/api/config', { signal: controller.signal, cache: 'no-store' })
        if (!response.ok) return
        const config: { default_language?: unknown } = await response.json()
        if (!controller.signal.aborted && isLanguage(config.default_language)) {
          setDefaultLanguage(config.default_language)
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
    order.splice(index + step, 0, ...order.splice(index, 1))
    save({ ...prefs, order })
  }

  return (
    <main data-theme={prefs.theme}>
      <div className="shell">
        <header>
          <h1>
            <LayoutGrid /> {text.title}
          </h1>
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
                  onClick={() => save({ ...prefs, theme })}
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
              save({ ...prefs, language: isLanguage(value) ? value : null })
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
          <button className="edit" aria-expanded={editing} onClick={() => setEditing(!editing)}>
            {editing ? <Check /> : <SlidersHorizontal />}
            {editing ? text.done : text.edit}
          </button>
        </header>
        {editing && (
          <section className="settings" aria-label={text.widgetSettings}>
            {prefs.order.map((id, index) => (
              <div key={id}>
                <label>
                  <input
                    type="checkbox"
                    checked={!prefs.hidden.includes(id)}
                    onChange={(event) =>
                      save({
                        ...prefs,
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
                  disabled={index === prefs.order.length - 1}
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
                  onChange={(event) => save({ ...prefs, rows: Number(event.target.value) })}
                >
                  {rowOptions.map((rows) => (
                    <option key={rows}>{rows}</option>
                  ))}
                </select>
              </label>
              <button onClick={() => save({ ...defaultPreferences, language: prefs.language })}>
                {text.reset}
              </button>
            </div>
          </section>
        )}
        <div className="grid">
          {!visible.length && <button onClick={() => setEditing(true)}>{text.addWidgets}</button>}
          {visible.map((id, index) => {
            if (id === 'trains') return <Departures key={id} rows={prefs.rows} language={language} />

            const paired = [visible[index - 1], visible[index + 1]].some(
              (neighbor) => neighbor === 'clock' || neighbor === 'weather',
            )
            return (
              <section key={id} className={paired ? id : `${id} wide`}>
                {id === 'weather' ? <Weather language={language} /> : <Clock language={language} />}
              </section>
            )
          })}
        </div>
      </div>
    </main>
  )
}
