import { Plus, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { createBoard, deleteBoard, listBoards, type BoardSummary } from './api'
import { EmptyState } from '../ui/EmptyState'
import { ErrorNote } from '../ui/ErrorNote'
import { deleteWithUndo } from '../ui/Toast'

const KIND_FILL: Record<string, string> = { note: 'var(--raised)', scene: 'var(--accent-mid)', image: 'var(--line)', material: 'var(--line)', frame: 'transparent' }

/** A tiny map of a board: its blocks as rectangles, scaled to fit. */
function Preview({ blocks }: { blocks: BoardSummary['blocks'] }) {
  if (!blocks.length) return <div className="board-preview empty" aria-hidden="true">Empty board</div>
  const minX = Math.min(...blocks.map((b) => b.x)), minY = Math.min(...blocks.map((b) => b.y))
  const maxX = Math.max(...blocks.map((b) => b.x + b.w)), maxY = Math.max(...blocks.map((b) => b.y + b.h))
  const pad = 40
  return (
    <svg className="board-preview" viewBox={`${minX - pad} ${minY - pad} ${maxX - minX + pad * 2} ${maxY - minY + pad * 2}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      {blocks.map((b) => <rect key={b.id} x={b.x} y={b.y} width={b.w} height={b.h} rx={14} fill={KIND_FILL[b.type] ?? 'var(--raised)'} stroke="var(--ink-2)" strokeOpacity={0.25} strokeWidth={4} />)}
    </svg>
  )
}

const when = (iso: string) => new Date(iso.endsWith('Z') ? iso : `${iso}Z`).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

/** Every board as a card with a little map of it. */
export function BoardsHome() {
  const [boards, setBoards] = useState<BoardSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(() => { listBoards().then(setBoards).catch((e) => setError(String(e.message ?? e))) }, [])
  useEffect(load, [load])
  const [pending, setPending] = useState(0)
  const [moving, setMoving] = useState(false)
  const [due, setDue] = useState(0)
  useEffect(() => {
    fetch('/api/board-migration').then((r) => (r.ok ? r.json() : { chats: 0 })).then((d) => setPending(d.chats)).catch(() => {})
    fetch('/api/review/count').then((r) => (r.ok ? r.json() : { due: 0 })).then((d) => setDue(d.due)).catch(() => {})
  }, [])
  const bringIn = () => {
    setMoving(true)
    fetch('/api/board-migration', { method: 'POST' }).then((r) => r.json()).then(() => { setPending(0); load() }).catch((e) => setError(String(e))).finally(() => setMoving(false))
  }
  const make = () => createBoard().then((b) => { location.hash = `#/board/${b.id}` }).catch((e) => setError(String(e.message ?? e)))
  return (
    <main className="boards-home">
      <header>
        <h1>Boards</h1>
        <div className="home-actions">
          <a href="#/review" className="btn">Review{due ? ` · ${due} due` : ''}</a>
          <button type="button" className="btn primary" onClick={() => void make()}><Plus size={16} aria-hidden="true" /> New board</button>
        </div>
      </header>
      {error && <ErrorNote message={error} onRetry={() => location.reload()} />}
      {pending > 0 && (
        <div className="migrate-banner">
          <span>{pending} chat{pending === 1 ? ' is' : 's are'} not on a board yet. Each becomes a board with its questions, answers, quizzes and visuals; the chats stay as they are.</span>
          <button type="button" className="btn primary" disabled={moving} aria-busy={moving} onClick={bringIn}>{moving ? 'Bringing them in…' : 'Bring them in'}</button>
        </div>
      )}
      {boards?.length === 0 && <EmptyState figure="boards" title="No boards yet">A board is a canvas for one topic: notes, visuals, quizzes and your files, laid out the way you think. Start one with New board, or open any chat as a board.</EmptyState>}
      <ul className="boards-grid">
        {boards?.map((b) => (
          <li key={b.id}>
            <a href={`#/board/${b.id}`} className="board-card">
              <Preview blocks={b.blocks} />
              <span className="board-card-title">{b.title}</span>
              <span className="muted">{b.blocks.length} block{b.blocks.length === 1 ? '' : 's'} · {when(b.updated_at)}</span>
            </a>
            <button type="button" className="remove" aria-label={`Delete ${b.title}`}
              onClick={() => deleteWithUndo(`"${b.title}" deleted`, () => setBoards((all) => all?.filter((x) => x.id !== b.id) ?? null), load, () => deleteBoard(b.id))}>
              <Trash2 size={14} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </main>
  )
}
