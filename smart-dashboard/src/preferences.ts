import { useEffect, useState } from 'react'
import { isLanguage } from './i18n'
import type { Language } from './i18n'

const widgets = ['clock', 'weather', 'trains'] as const
type Widget = (typeof widgets)[number]
export const themes = ['auto', 'light', 'dark'] as const
type Theme = (typeof themes)[number]
export const rowOptions = [3, 4, 5, 6]

interface Preferences {
  theme: Theme
  language: Language | null
  order: Widget[]
  hidden: Widget[]
  rows: number
}

export const defaultPreferences: Preferences = {
  theme: 'auto',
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

function readPreferences(): Preferences {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
    if (!stored || typeof stored !== 'object') return defaultPreferences

    const storedPreferences = stored as Partial<Record<keyof Preferences, unknown>>
    const { theme: storedTheme, language, order, hidden, rows } = storedPreferences
    // Migrate theme values from dashboards saved before localization.
    const theme =
      storedTheme === 'clair' ? 'light' : storedTheme === 'sombre' ? 'dark' : storedTheme
    return {
      theme: isTheme(theme) ? theme : defaultPreferences.theme,
      language: isLanguage(language) ? language : null,
      order:
        Array.isArray(order) &&
        order.every(isWidget) &&
        new Set(order).size === widgets.length &&
        order.length === widgets.length
          ? order
          : defaultPreferences.order,
      hidden: Array.isArray(hidden) ? hidden.filter(isWidget) : defaultPreferences.hidden,
      rows: typeof rows === 'number' && rowOptions.includes(rows) ? rows : defaultPreferences.rows,
    }
  } catch {
    return defaultPreferences
  }
}

export function usePreferences() {
  const [preferences, setPreferences] = useState(readPreferences)

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(preferences))
    } catch {
      // The dashboard still works when storage is blocked.
    }
  }, [preferences])

  return [preferences, setPreferences] as const
}
