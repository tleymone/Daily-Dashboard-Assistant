import { useEffect, useRef, useState } from 'react'

export function useFeed<T>(url: string, delay: (data: T) => number, maxStaleAge = Infinity, headers?: HeadersInit) {
  const [snapshot, setSnapshot] = useState<{ data: T; at: number }>()
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const refresh = useRef<() => void>(() => undefined)

  useEffect(() => {
    let timer: number
    let active: AbortController | undefined
    let disposed = false
    let retry = 15000

    async function load() {
      if (disposed || active || document.hidden) return
      window.clearTimeout(timer)
      active = new AbortController()
      const request = active
      const timeout = window.setTimeout(() => request.abort(), 15000)
      setBusy(true)
      try {
        const response = await fetch(url, { signal: request.signal, cache: 'no-store', headers, redirect: 'error' })
        if (response.status === 401) window.dispatchEvent(new Event('device-denied'))
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        const data: T = await response.json()
        if (disposed || request !== active) return
        timer = window.setTimeout(load, delay(data))
        setSnapshot({ data, at: Date.now() })
        setFailed(false)
        retry = 15000
      } catch {
        if (disposed || request !== active) return
        const oldestAccepted = Date.now() - maxStaleAge
        setSnapshot((previous) => (previous && previous.at > oldestAccepted ? previous : undefined))
        setFailed(true)
        timer = window.setTimeout(load, retry)
        retry = Math.min(120000, retry * 2)
      } finally {
        window.clearTimeout(timeout)
        if (active === request) {
          active = undefined
          if (!disposed) setBusy(false)
        }
      }
    }

    refresh.current = () => {
      active?.abort()
      active = undefined
      void load()
    }
    timer = window.setTimeout(load, 0)
    document.addEventListener('visibilitychange', load)
    window.addEventListener('online', load)
    return () => {
      disposed = true
      active?.abort()
      window.clearTimeout(timer)
      refresh.current = () => undefined
      document.removeEventListener('visibilitychange', load)
      window.removeEventListener('online', load)
    }
  }, [url, delay, maxStaleAge, headers])
  return { ...snapshot, failed, busy, refresh: () => refresh.current() }
}
