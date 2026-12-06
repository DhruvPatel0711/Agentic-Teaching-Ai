import { FileText, Link as LinkIcon, Trash2, UploadCloud } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { deleteDocument, fetchDocuments, uploadDocument, type DocumentInfo } from '../chat/socket'

const ACCEPT = '.pdf,.docx,.pptx,.txt,.md,.html,.htm'

/** Study materials: drop a file anywhere on the panel, pick one, or paste a link. */
export function Materials() {
  const [docs, setDocs] = useState<DocumentInfo[]>([])
  const [busy, setBusy] = useState<string | null>(null) // what is being added right now
  const [error, setError] = useState<string | null>(null)
  const [url, setUrl] = useState('')
  const [over, setOver] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  const refresh = useCallback(() => fetchDocuments().then(setDocs).catch((e) => setError(String(e))), [])

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (docs.some((d) => d.status === 'processing')) void refresh()
    }, 1500)
    return () => window.clearInterval(timer)
  }, [docs, refresh])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const add = async (input: File | string) => {
    setBusy(typeof input === 'string' ? 'Reading the page…' : `Sending ${input.name}…`)
    setError(null)
    try {
      await uploadDocument(input)
      await refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }
  const processing = docs.filter((d) => d.status === 'processing').length

  return (
    <section
      className={`materials${over ? ' over' : ''}`}
      aria-label="Study materials"
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        const f = e.dataTransfer.files[0]
        if (f) void add(f)
      }}
    >
      <h2>Materials</h2>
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
        <p className="stage" role="status">
          <span className="spinner" aria-hidden="true" /> {busy ?? `Reading ${processing} file${processing > 1 ? 's' : ''}, splitting and indexing…`}
        </p>
      )}
      {error && <p className="error small" role="alert">{error}</p>}
      <ul>
        {docs.map((d) => (
          <li key={d.id}>
            <FileText size={14} aria-hidden="true" />
            <span className="doc-title" title={d.source}>{d.title}</span>
            <span className={`doc-status ${d.status}`} title={d.error ?? undefined}>{d.status === 'ready' ? `${d.n_chunks} parts` : d.status}</span>
            <button type="button" className="remove" aria-label={`Remove ${d.title}`} title="Remove" onClick={() => void deleteDocument(d.id).then(refresh)}>
              <Trash2 size={13} aria-hidden="true" />
            </button>
          </li>
        ))}
        {docs.length === 0 && <li className="muted">Nothing uploaded yet. Your answers will cite what you add.</li>}
      </ul>
    </section>
  )
}
