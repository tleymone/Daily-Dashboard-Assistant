import { useState } from 'react'
import { ChevronRight, StickyNote, Trash2 } from 'lucide-react'
import { formats, messages, type Language } from '../i18n'
import { useFeed } from '../useFeed'

type Note = { id: number; text: string; created_at: string }
const interval = () => 15000

type Props = { language: Language; openNotes?: () => void; compact?: boolean }

export default function Notes({ language, openNotes, compact }: Props) {
  if (compact) return <NoteList language={language} compact openNotes={openNotes} />
  return <section className="notes">
    <div className="heading"><h2><StickyNote />{messages[language].widgets.notes}</h2></div>
    <NoteList language={language} openNotes={openNotes} />
  </section>
}

function NoteList({ language, openNotes, compact }: Props) {
  const { data, failed, refresh } = useFeed<Note[]>('/api/notes', interval, 0)
  const [pending, setPending] = useState<number>()
  const [error, setError] = useState(false)
  const text = messages[language].notes
  if (compact) return data?.length ? (
    <button onClick={openNotes} title={text.viewAll}>
      <StickyNote />{messages[language].widgets.notes} · {formats[language].number.format(data.length)}
    </button>
  ) : null

  async function remove(id: number) {
    setPending(id)
    setError(false)
    try {
      const response = await fetch(`/api/notes/${id}`, {
        method: 'DELETE', redirect: 'error', signal: AbortSignal.timeout(15000),
      })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      refresh()
    } catch {
      setError(true)
    } finally {
      setPending(undefined)
    }
  }

  return <>
    {openNotes && data && data.length > 0 && (
      <button className="notes-summary" onClick={openNotes} title={text.viewAll}>
        <StickyNote aria-hidden="true" />
        <strong>{text.count(data.length, formats[language].number.format(data.length))}</strong>
        {data.slice(0, 2).map(note => <span className="note-preview" key={note.id}>{note.text}</span>)}
        <ChevronRight aria-hidden="true" />
      </button>
    )}
    <div aria-live="polite">
      {failed && <p>{text.error}</p>}
      {error && <p>{text.failed}</p>}
      {data?.length === 0 && <p>{text.empty}</p>}
      {data?.map((note) => (
        <article key={note.id}>
          <div><span>{note.text}</span><time dateTime={note.created_at}>{formats[language].dateTime.format(new Date(note.created_at))}</time></div>
          <button disabled={pending !== undefined} title={text.remove} aria-label={`${text.remove} : ${note.text}`}
            onClick={() => remove(note.id)}><Trash2 /></button>
        </article>
      ))}
    </div>
  </>
}
