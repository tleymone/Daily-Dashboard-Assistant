import { useEffect, useState } from 'react'
import { isLanguage } from './i18n'
import type { Language } from './i18n'

const widgets = ['clock', 'weather', 'trains', 'notes'] as const
type Widget = (typeof widgets)[number]
export const themes = ['auto', 'light', 'dark'] as const
type Theme = (typeof themes)[number]
export const rowOptions = [3, 4, 5, 6]
export const standbyStyles = ['minimal', 'landscape', 'centered'] as const
export type StandbyStyle = (typeof standbyStyles)[number]

interface Preferences {
  name: string
  theme: Theme
  standbyStyle: StandbyStyle
  language: Language | null
  order: Widget[]
  hidden: Widget[]
  rows: number
}

type PreferenceValues = Partial<Record<keyof Preferences, unknown>>

export const defaultPreferences: Preferences = {
  name: '',
  theme: 'auto',
  standbyStyle: 'minimal',
  language: null,
  order: [...widgets],
  hidden: [],
  rows: 4,
}

const storageKey = 'dashboard.v1'

function isWidget(value: unknown): value is Widget {
  return widgets.some((widget) => widget === value)
}

function isTheme(value: unknown): value is Theme {
  return themes.some((theme) => theme === value)
}

export function parsePreferences(values: PreferenceValues): Partial<Preferences> {
  const { name, theme, language, order, hidden, rows } = values
  const preferences: Partial<Preferences> = {}
  if (typeof name === 'string') preferences.name = name.slice(0, 24)
  if (isTheme(theme)) preferences.theme = theme
  const standbyStyle = standbyStyles.find(style => style === values.standbyStyle)
  if (standbyStyle) preferences.standbyStyle = standbyStyle
  if (language === null || isLanguage(language)) preferences.language = language
  if (Array.isArray(order) && new Set(order).size === order.length && order.every(isWidget)) {
    preferences.order = [...order, ...widgets.filter((id) => !order.includes(id))]
  }
  if (Array.isArray(hidden)) preferences.hidden = hidden.filter(isWidget)
  if (typeof rows === 'number' && rowOptions.includes(rows)) preferences.rows = rows
  return preferences
}

function readPreferences(): Partial<Preferences> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
    if (!stored || typeof stored !== 'object') return {}

    const storedPreferences = stored as PreferenceValues
    const { theme: storedTheme } = storedPreferences
    // Migrate theme values from dashboards saved before localization.
    const theme =
      storedTheme === 'clair' ? 'light' : storedTheme === 'sombre' ? 'dark' : storedTheme
    return parsePreferences({ ...storedPreferences, theme })
  } catch {
    return {}
  }
}

export function usePreferences(defaults: Preferences) {
  const [overrides, setOverrides] = useState(readPreferences)

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(overrides))
    } catch {
      // The dashboard still works when storage is blocked.
    }
  }, [overrides])

  function save(changes: Partial<Preferences>) {
    setOverrides((previous) => ({ ...previous, ...changes }))
  }

  function reset() {
    setOverrides(({ language }) => isLanguage(language) ? { language } : {})
  }

  return [{ ...defaults, ...overrides }, save, reset] as const
}
