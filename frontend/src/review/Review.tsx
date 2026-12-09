import { createEmptyCard, FSRS, Rating, type Card as FsrsCard, type Grade } from 'ts-fsrs'
import { useEffect, useMemo, useState } from 'react'
import { Markdown } from '../chat/Markdown'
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

/** Today's due cards across every board, scheduled with FSRS: recall first, then reveal and rate.
 *  Shown inside a chat when the learner says yes to the tutor's offer. */
export function ReviewDeck() {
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
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return // typing in chat
      if (!shown && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); setShown(true) }
      else if (shown) { const o = options.find((x) => x.key === e.key); if (o) void rate(o) }
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  })

  return (
    <section className="review in-chat" aria-label="Review">
      {error && <ErrorNote message={error} onRetry={() => location.reload()} />}
      {cards === null && !error && <p className="muted">Loading…</p>}
      {cards && !card && (
        <p className="hint" role="status">{done ? `Done: ${done} card${done === 1 ? '' : 's'} reviewed. Each comes back just before you would forget it.` : 'Nothing is due right now.'}</p>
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
    </section>
  )
}

const ASKED = 'tutor-review-asked'

/** The tutor asks, at most once a day on a new chat, whether to go over what is due. Yes opens the deck here. */
export function ReviewOffer() {
  const [due, setDue] = useState(0)
  const [state, setState] = useState<'ask' | 'open' | 'closed'>('ask')
  useEffect(() => {
    if (localStorage.getItem(ASKED) === new Date().toDateString()) return
    fetch('/api/review/count').then((r) => (r.ok ? r.json() : { due: 0 })).then((d: { due: number }) => setDue(d.due)).catch(() => {})
  }, [])
  if (!due || state === 'closed') return null
  const answer = (yes: boolean) => { localStorage.setItem(ASKED, new Date().toDateString()); setState(yes ? 'open' : 'closed') }
  return (
    <div className="msg assistant review-offer">
      {state === 'ask' ? (
        <>
          <p>You have <strong>{due}</strong> question{due === 1 ? '' : 's'} due from earlier quizzes. A quick review first? It takes about {Math.max(1, Math.round(due / 3))} minute{due < 6 ? '' : 's'}.</p>
          <div className="card-actions">
            <button type="button" className="btn primary" onClick={() => answer(true)}>Yes, review</button>
            <button type="button" className="btn" onClick={() => answer(false)}>Not now</button>
          </div>
        </>
      ) : <ReviewDeck />}
    </div>
  )
}
