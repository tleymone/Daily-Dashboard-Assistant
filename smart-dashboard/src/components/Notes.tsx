import { useMemo, useState } from 'react'
import { Lock, StickyNote, Trash2 } from 'lucide-react'
import { formats, messages, type Language } from '../i18n'
import { useFeed } from '../useFeed'

type Note = { id: number; text: string; created_at: string }
const storage = 'dashboard.notes.key'
const interval = () => 15000

// Cast receivers may block storage. Keep the link credential in memory only.
const fragment = new URLSearchParams(location.hash.slice(1))
let castKey = fragment.get('notesKey')
if (castKey !== null) {
  fragment.delete('notesKey')
  const remaining = fragment.toString()
  history.replaceState(history.state, '', location.pathname + location.search + (remaining ? `#${remaining}` : ''))
}

export default function Notes({ language }: { language: Language }) {
  const [key, setKey] = useState(() => {
    if (castKey) return castKey
    try { return localStorage.getItem(storage) ?? '' } catch { return '' }
  })
  const text = messages[language].notes

  function changeKey(value: string) {
    castKey = null
    setKey(value)
    try {
      if (value) localStorage.setItem(storage, value)
      else localStorage.removeItem(storage)
    } catch { /* Storage may be blocked. */ }
  }

  return (
    <section className="notes">
      <div className="heading">
        <h2><StickyNote />{messages[language].widgets.notes}</h2>
        {key && <button title={text.lock} aria-label={text.lock} onClick={() => changeKey('')}><Lock /></button>}
      </div>
      {key ? <NoteList language={language} token={key} /> : (
        <form onSubmit={(event) => {
          event.preventDefault()
          changeKey(String(new FormData(event.currentTarget).get('token') ?? '').trim())
        }}>
          <input type="password" name="token" required placeholder={text.key} aria-label={text.key} />
          <button>{text.unlock}</button>
        </form>
      )}
    </section>
  )
}

function NoteList({ language, token }: { language: Language; token: string }) {
  const headers = useMemo(() => ({ 'X-Notes-Key': token }), [token])
  const { data, failed, refresh } = useFeed<Note[]>('/api/notes', interval, 0, headers)
  const [pending, setPending] = useState<number>()
  const [error, setError] = useState(false)
  const text = messages[language].notes

  async function remove(id: number) {
    if (!window.confirm(text.confirm)) return
    setPending(id)
    setError(false)
    try {
      const response = await fetch(`/api/notes/${id}`, {
        method: 'DELETE', headers, redirect: 'error', signal: AbortSignal.timeout(15000),
      })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      refresh()
    } catch {
      setError(true)
    } finally {
      setPending(undefined)
    }
  }

  return (
    <div aria-live="polite">
      {failed && <p>{text.error}</p>}
      {error && <p>{text.failed}</p>}
      {data?.length === 0 && <p>{text.empty}</p>}
      {data?.map((note) => (
        <article key={note.id}>
          <div>{note.text}<time dateTime={note.created_at}>{formats[language].dateTime.format(new Date(note.created_at))}</time></div>
          <button disabled={pending !== undefined} title={text.remove} aria-label={`${text.remove} : ${note.text}`}
            onClick={() => remove(note.id)}><Trash2 /></button>
        </article>
      ))}
    </div>
  )
}
