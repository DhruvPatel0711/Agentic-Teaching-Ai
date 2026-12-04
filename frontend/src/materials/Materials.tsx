import { useCallback, useEffect, useRef, useState } from 'react'
import {
  deleteDocument,
  fetchDocuments,
  uploadDocument,
  type DocumentInfo,
} from '../chat/socket'

type Props = { onReadyCount: (n: number) => void }

const ACCEPT = '.pdf,.docx,.pptx,.txt,.md,.html,.htm'

export function Materials({ onReadyCount }: Props) {
  const [docs, setDocs] = useState<DocumentInfo[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [url, setUrl] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)

  const refresh = useCallback(
    () =>
      fetchDocuments()
        .then((list) => {
          setDocs(list)
          onReadyCount(list.filter((d) => d.status === 'ready').length)
        })
        .catch((e) => setError(String(e))),
    [onReadyCount],
  )

  useEffect(() => {
    // Poll while anything is still being processed.
    const timer = window.setInterval(
      () => {
        if (docs.some((d) => d.status === 'processing')) void refresh()
      },
      1500,
    )
    return () => window.clearInterval(timer)
  }, [docs, refresh])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const add = async (input: File | string) => {
    setBusy(true)
    setError(null)
    try {
      await uploadDocument(input)
      await refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="materials" aria-label="Study materials">
      <h2>Materials</h2>
      <div className="add">
        <input
          ref={fileInput}
          type="file"
          accept={ACCEPT}
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void add(f)
            e.target.value = ''
          }}
        />
        <button type="button" disabled={busy} onClick={() => fileInput.current?.click()}>
          Upload file
        </button>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (url.trim()) void add(url.trim()).then(() => setUrl(''))
          }}
        >
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="or paste a link…"
            aria-label="Web page address"
          />
        </form>
      </div>
      {error && (
        <p className="error small" role="alert">
          {error}
        </p>
      )}
      <ul>
        {docs.map((d) => (
          <li key={d.id}>
            <span className="doc-title" title={d.source}>
              {d.title}
            </span>
            <span className={`doc-status ${d.status}`} title={d.error ?? undefined}>
              {d.status === 'ready' ? `${d.n_chunks} parts` : d.status}
            </span>
            <button
              type="button"
              className="remove"
              aria-label={`Remove ${d.title}`}
              onClick={() => void deleteDocument(d.id).then(refresh)}
            >
              ×
            </button>
          </li>
        ))}
        {docs.length === 0 && <li className="muted">Nothing uploaded yet.</li>}
      </ul>
    </section>
  )
}
