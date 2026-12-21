import { useState } from 'react'

// Strip both credentials before rendering, even if a widget is hidden.
const fragment = new URLSearchParams(location.hash.slice(1))
const keys = { notes: fragment.get('notesKey'), calendar: fragment.get('calendarKey') }
if (keys.notes !== null || keys.calendar !== null) {
  fragment.delete('notesKey')
  fragment.delete('calendarKey')
  const remaining = fragment.toString()
  history.replaceState(history.state, '', location.pathname + location.search + (remaining ? `#${remaining}` : ''))
}

export function useDisplayKey(widget: keyof typeof keys) {
  const storage = `dashboard.${widget}.key`
  const [key, setKey] = useState(() => {
    if (keys[widget] !== null) return keys[widget]
    try { return localStorage.getItem(storage) ?? '' } catch { return '' }
  })

  function changeKey(value: string) {
    keys[widget] = value
    setKey(value)
    try {
      if (value) localStorage.setItem(storage, value)
      else localStorage.removeItem(storage)
    } catch { /* Cast receivers may block storage. */ }
  }
  return [key, changeKey] as const
}
