import { createEmptyCard, FSRS, Rating, type Card as FsrsCard, type Grade } from 'ts-fsrs'
import { useEffect, useMemo, useState } from 'react'
import { Markdown } from '../chat/Markdown'
import { EmptyState } from '../ui/EmptyState'
import { ErrorNote } from '../ui/ErrorNote'

type Due = { id: string; board_id: string; board_title: string; front: string; back: string; topic: string; state: Record<string, unknown> | null; due: string }

// shortcut: the deprecated FSRS class is the synchronous scheduler in ts-fsrs 6; switch to
// DefaultScheduler (async) if the class is removed
const scheduler = new FSRS({})
const GRADES: { grade: Grade; label: string; key: string }[] = [
  { grade: Rating.Again, label: 'Again', key: '1' },
  { grade: Rating.Hard, label: 'Hard', key: '2' },
  { grade: Rating.Good, label: 'Good', key: '3' },
  { grade: Rating.Easy, label: 'Easy', key: '4' },
]

function asCard(state: Record<string, unknown> | null): FsrsCard {
  if (!state) return createEmptyCard(new Date())
  return { ...(state as unknown as FsrsCard), due: new Date(String(state.due)), last_review: state.last_review ? new Date(String(state.last_review)) : undefined }
}

const inWords = (from: Date, to: Date) => {
  const mins = Math.round((to.getTime() - from.getTime()) / 60000)
  if (mins < 60) return `${Math.max(1, mins)} min`
  if (mins < 60 * 24) return `${Math.round(mins / 60)} h`
  return `${Math.round(mins / 1440)} d`
}

/** Today's due cards across every board, scheduled with FSRS: recall first, then reveal and rate. */
export function Review() {
  const [cards, setCards] = useState<Due[] | null>(null)
  const [index, setIndex] = useState(0)
  const [shown, setShown] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(0)

  useEffect(() => {
    fetch('/api/review/due').then((r) => (r.ok ? r.json() : Promise.reject(new Error(`review: ${r.status}`)))).then(setCards).catch((e) => setError(String(e.message ?? e)))
  }, [])

  const card = cards?.[index]
  const now = useMemo(() => new Date(), [card?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const options = useMemo(() => (card ? GRADES.map((g) => ({ ...g, next: scheduler.next(asCard(card.state), now, g.grade) })) : []), [card, now])

  const rate = async (g: (typeof options)[number]) => {
    if (!card) return
    const next = g.next.card
    await fetch(`/api/review/${card.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ state: next, due: next.due.toISOString() }) })
      .catch(() => setError('Could not save that rating.'))
    setDone((d) => d + 1)
    setShown(false)
    setIndex((i) => i + 1)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return
      if (!shown && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); setShown(true) }
      else if (shown) { const o = options.find((x) => x.key === e.key); if (o) void rate(o) }
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  })

  return (
    <main className="review profile">
      
      <h1>Review</h1>
      {error && <ErrorNote message={error} onRetry={() => location.reload()} />}
      {cards === null && !error && <p className="muted">Loading…</p>}
      {cards && !card && (
        <EmptyState figure="review" title={done ? 'Done for now' : 'Nothing is due'}>{done ? `${done} card${done === 1 ? '' : 's'} reviewed. They come back when they are due.` : 'Quizzes and practice on your boards become review cards automatically, and come back here when they are due.'}</EmptyState>
      )}
      {card && (
        <section className="review-card" aria-label="Review card">
          <p className="muted review-meta">{index + 1} of {cards!.length} · {card.board_title}{card.topic ? ` · ${card.topic}` : ''}</p>
          <div className="review-progress" role="progressbar" aria-label="Cards reviewed" aria-valuemin={0} aria-valuemax={cards!.length} aria-valuenow={index}>
            <span style={{ transform: `scaleX(${index / cards!.length})` }} />
          </div>
          <div className="review-front"><Markdown text={card.front} /></div>
          {!shown ? (
            <button type="button" className="btn primary" onClick={() => setShown(true)}>Show answer <kbd>Space</kbd></button>
          ) : (
            <>
              <div className="review-back"><Markdown text={card.back} /></div>
              <p className="muted review-ask">How well did you remember it?</p>
              <div className="review-grades" role="group" aria-label="Rate your recall">
                {options.map((o) => (
                  <button key={o.label} type="button" className={`btn grade-${o.label.toLowerCase()}${o.grade === Rating.Good ? ' primary' : ''}`} onClick={() => void rate(o)}>
                    {o.label} <span className="muted">{inWords(now, o.next.card.due)}</span> <kbd>{o.key}</kbd>
                  </button>
                ))}
              </div>
            </>
          )}
        </section>
      )}
    </main>
  )
}
