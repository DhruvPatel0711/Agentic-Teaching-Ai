import { FileText, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { deleteDocument, type DocumentInfo } from '../chat/socket'
import { EmptyState } from '../ui/EmptyState'
import { ErrorNote } from '../ui/ErrorNote'
import { deleteWithUndo } from '../ui/Toast'

type Item = DocumentInfo & { chats: { id: string; title: string }[] }

/** Everything the tutor can read, across all chats, and which chats use each file. */
export function Library() {
  const [items, setItems] = useState<Item[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(() => {
    fetch('/api/library').then((r) => (r.ok ? r.json() : Promise.reject(new Error(`library: ${r.status}`)))).then(setItems).catch((e) => setError(String(e)))
  }, [])
  useEffect(load, [load])

  return (
    <main className="library profile">
      
      <h1>Materials library</h1>
      <p className="hint">Everything you have uploaded. A chat only reads the files added to it; this page shows which chats use each one. Deleting here removes the file from every chat for good.</p>
      {error && <ErrorNote message={error} onRetry={() => location.reload()} />}
      {items === null && !error && <p className="muted">Loading…</p>}
      {items?.length === 0 && <EmptyState figure="library" title="Nothing here yet">Drop a document, slides, a spreadsheet, a recording or a picture into any chat. The tutor reads it and can cite it; everything you add is listed here.</EmptyState>}
      <ul className="library-list" aria-label="Materials">
        {items?.map((d) => (
          <li key={d.id}>
            <FileText size={18} aria-hidden="true" />
            <div className="library-main">
              <strong title={d.source}>{d.title}</strong>
              <span className="muted">
                {d.kind} · {d.status === 'ready' ? `${d.n_chunks} parts` : d.status}
                {d.chats.length === 0 ? ' · not used by any chat' : ` · used by ${d.chats.length} chat${d.chats.length > 1 ? 's' : ''}`}
              </span>
              {d.chats.length > 0 && (
                <span className="library-chats">
                  {d.chats.map((c) => <a key={c.id} href={`#/c/${c.id}`}>{c.title}</a>)}
                </span>
              )}
            </div>
            <button type="button" className="remove" aria-label={`Delete ${d.title} for good`} title="Delete for good"
              onClick={() => deleteWithUndo(`"${d.title}" deleted from every chat`, () => setItems((all) => all?.filter((x) => x.id !== d.id) ?? null), load, () => deleteDocument(d.id))}>
              <Trash2 size={15} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </main>
  )
}
