import { FileText } from 'lucide-react'
import { useEffect, useState } from 'react'
import { fetchDocuments, type DocumentInfo } from './socket'

/** "@word" at the end of the text: the query for the material picker, or null. */
export const mentionAt = (text: string): string | null => /(?:^|\s)@([^\s@]*)$/.exec(text)?.[1] ?? null

/** The list that opens on "@": your ready files, filtered by what follows the @. Arrow keys and Enter pick. */
export function MaterialPicker({ query, exclude, onPick, keyRef }: {
  query: string
  exclude: string[]
  onPick: (d: DocumentInfo) => void
  keyRef: { current: ((e: React.KeyboardEvent) => boolean) | null } // the text box hands its keys here first
}) {
  const [docs, setDocs] = useState<DocumentInfo[] | null>(null)
  const [at, setAt] = useState(0)
  useEffect(() => { fetchDocuments().then(setDocs).catch(() => setDocs([])) }, [])
  const q = query.toLowerCase()
  const shown = (docs ?? []).filter((d) => d.status === 'ready' && !exclude.includes(d.id) && d.title.toLowerCase().includes(q)).slice(0, 8)
  const i = Math.min(at, Math.max(0, shown.length - 1))
  useEffect(() => {
    keyRef.current = (e) => {
      if (!shown.length) return false
      if (e.key === 'ArrowDown') setAt((i + 1) % shown.length)
      else if (e.key === 'ArrowUp') setAt((i - 1 + shown.length) % shown.length)
      else if (e.key === 'Enter' || e.key === 'Tab') onPick(shown[i])
      else return false
      return true
    }
    return () => { keyRef.current = null }
  })
  return (
    <div className="plus-menu mention" role="listbox" aria-label="Your files">
      {docs === null ? <p className="hint">Loading your files…</p>
        : shown.length === 0 ? <p className="hint">{docs.length ? 'No file matches.' : 'No files yet. Add some from the + menu.'}</p>
        : shown.map((d, k) => (
          <button key={d.id} type="button" role="option" aria-selected={k === i} onMouseDown={(e) => e.preventDefault()} onClick={() => onPick(d)}>
            <FileText size={16} aria-hidden="true" /><span>{d.title}</span><span className="hint">{d.kind}</span>
          </button>
        ))}
    </div>
  )
}
