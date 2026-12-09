import { FileText, Library, Link as LinkIcon, Trash2, UploadCloud, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { attachDocument, deleteDocument, detachDocument, fetchChatDocuments, fetchDocuments, uploadToChat, type DocumentInfo } from '../chat/socket'
import { deleteWithUndo } from '../ui/Toast'

const ACCEPT = '.pdf,.docx,.pptx,.txt,.md,.html,.htm'

/**
 * The study materials of ONE conversation: what the tutor may read in this chat. Files are added
 * here (or taken from the library of everything uploaded before) and can be removed from the chat
 * without being deleted, or deleted from the library for good.
 */
export function Materials({ conversationId, ensure, onClose, onCount }: { conversationId: string | null; ensure: () => Promise<string>; onClose: () => void; onCount?: (n: number) => void }) {
  const [docs, setDocs] = useState<DocumentInfo[]>([])
  const [library, setLibrary] = useState<DocumentInfo[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [url, setUrl] = useState('')
  const [over, setOver] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const latest = useRef(0) // answers can arrive out of order; only the newest request may update the lists

  const refresh = useCallback(async (forId?: string) => {
    const id = forId ?? conversationId
    const mine_ = ++latest.current
    try {
      const [mine, all] = await Promise.all([id ? fetchChatDocuments(id) : Promise.resolve([]), fetchDocuments()])
      if (mine_ !== latest.current) return
      setDocs(mine)
      setLibrary(all)
      onCount?.(mine.length)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [conversationId, onCount])

  useEffect(() => { void refresh() }, [refresh])
  useEffect(() => {
    const timer = window.setInterval(() => { if (docs.some((d) => d.status === 'processing')) void refresh() }, 1500)
    return () => window.clearInterval(timer)
  }, [docs, refresh])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [onClose])

  const run = async (label: string, job: (id: string) => Promise<void>) => {
    setBusy(label)
    setError(null)
    try {
      const id = await ensure()
      await job(id)
      await refresh(id) // the page's own id may not have caught up yet
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }
  const add = (input: File | string) => run(typeof input === 'string' ? 'Reading the page…' : `Sending ${input.name}…`, (id) => uploadToChat(id, input))
  const mineIds = new Set(docs.map((d) => d.id))
  const others = library.filter((d) => !mineIds.has(d.id))
  const processing = docs.filter((d) => d.status === 'processing').length

  return (
    <aside className={`materials materials-panel${over ? ' over' : ''}`} role="dialog" aria-label="Materials for this chat"
      onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) void add(f) }}>
      <header>
        <div>
          <h2>Materials for this chat</h2>
          <p className="muted small-note">Only these are searched when you ask. Other chats cannot see them.</p>
        </div>
        <button type="button" className="icon-btn" aria-label="Close materials" onClick={onClose}><X size={16} aria-hidden="true" /></button>
      </header>
      <input ref={fileInput} type="file" accept={ACCEPT} hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void add(f); e.target.value = '' }} />
      <button type="button" className="drop" disabled={busy !== null} onClick={() => fileInput.current?.click()}>
        <UploadCloud size={20} aria-hidden="true" />
        <span>{over ? 'Drop it here' : 'Drop a file or click to choose'}</span>
        <small>PDF, Word, PowerPoint, text, web page</small>
      </button>
      <form onSubmit={(e) => { e.preventDefault(); if (url.trim()) void add(url.trim()).then(() => setUrl('')) }} className="linkform">
        <LinkIcon size={14} aria-hidden="true" />
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="or paste a link…" aria-label="Web page address" />
      </form>
      {(busy || processing > 0) && (
        <p className="stage" role="status"><span className="spinner" aria-hidden="true" /> {busy ?? `Reading ${processing} file${processing > 1 ? 's' : ''}, splitting and indexing…`}</p>
      )}
      {error && <p className="error small" role="alert">{error}</p>}

      <h3>In this chat · {docs.length}</h3>
      <ul aria-label="Materials in this chat">
        {docs.map((d) => (
          <li key={d.id}>
            <FileText size={14} aria-hidden="true" />
            <span className="doc-title" title={d.source}>{d.title}</span>
            <span className={`doc-status ${d.status}`} title={d.error ?? undefined}>{d.status === 'ready' ? `${d.n_chunks} parts` : d.status}</span>
            <button type="button" className="remove" aria-label={`Remove ${d.title} from this chat`} title="Remove from this chat (stays in the library)"
              onClick={() => conversationId && void run('Removing…', (id) => detachDocument(id, d.id))}>
              <X size={13} aria-hidden="true" />
            </button>
          </li>
        ))}
        {docs.length === 0 && <li className="muted">Nothing here yet. The tutor will answer from what it knows.</li>}
      </ul>

      {others.length > 0 && (
        <>
          <h3><Library size={14} aria-hidden="true" /> Library · {others.length}</h3>
          <ul aria-label="Library">
            {others.map((d) => (
              <li key={d.id}>
                <FileText size={14} aria-hidden="true" />
                <span className="doc-title" title={d.source}>{d.title}</span>
                <button type="button" className="chip-btn" onClick={() => void run('Adding…', (id) => attachDocument(id, d.id))}>Add</button>
                <button type="button" className="remove" aria-label={`Delete ${d.title} for good`} title="Delete for good"
                  onClick={() => deleteWithUndo(`"${d.title}" deleted from every chat`, () => setLibrary((all) => all.filter((x) => x.id !== d.id)), () => void refresh(), () => deleteDocument(d.id))}>
                  <Trash2 size={13} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </aside>
  )
}
