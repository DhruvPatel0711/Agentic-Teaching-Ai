import { useEffect, useState } from 'react'
import { fetchPassage, type Passage, type Source } from '../chat/socket'

type Props = { source: Source; onClose: () => void }

export function PassageViewer({ source, onClose }: Props) {
  const [passage, setPassage] = useState<Passage | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    fetchPassage(source.chunk_id)
      .then((p) => !cancelled && setPassage(p))
      .catch((e) => !cancelled && setError(String(e)))
    return () => {
      cancelled = true
    }
  }, [source.chunk_id])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <aside className="passage" role="dialog" aria-label={`Source ${source.n}`}>
      <header>
        <strong>
          [{source.n}] {source.title}
        </strong>
        <button type="button" onClick={onClose} aria-label="Close source">
          ×
        </button>
      </header>
      <p className="where">
        {[source.heading_path, source.page !== null ? `page ${source.page}` : null]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {error && <p className="error small">{error}</p>}
      {!passage && !error && <p className="muted">Loading…</p>}
      {passage && <div className="passage-text">{passage.text}</div>}
    </aside>
  )
}
