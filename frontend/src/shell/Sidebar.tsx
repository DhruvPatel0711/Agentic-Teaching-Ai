import { BookOpenCheck, Brain, FlaskConical, LayoutGrid, Library, Menu, Monitor, Moon, Plus, Sun, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { ConversationSummary } from '../chat/socket'
import { useTheme, type Theme } from '../ui/theme'

const THEMES: { id: Theme; label: string; icon: typeof Sun }[] = [
  { id: 'system', label: 'Match my computer', icon: Monitor },
  { id: 'light', label: 'Light', icon: Sun },
  { id: 'dark', label: 'Dark', icon: Moon },
]

/** The app's side column: brand, new chat, past conversations, places to go, materials, status. On a phone it is a drawer. */
export function Sidebar({
  conversations,
  activeId,
  connected,
  onOpen,
}: {
  conversations: ConversationSummary[]
  activeId: string | null
  connected: boolean
  onOpen: (id: string | null) => void
}) {
  const [open, setOpen] = useState(false)
  const [theme, setTheme] = useTheme()

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [open])

  const choose = (id: string | null) => {
    onOpen(id)
    setOpen(false)
  }

  return (
    <>
      <header className="topbar">
        <button type="button" className="icon-btn" aria-label="Open the menu" aria-expanded={open} aria-controls="sidebar" onClick={() => setOpen(true)}>
          <Menu size={18} aria-hidden="true" />
        </button>
        <strong>Tutor</strong>
      </header>
      {open && <div className="scrim" onClick={() => setOpen(false)} aria-hidden="true" />}
      <aside id="sidebar" className={`sidebar${open ? ' open' : ''}`} aria-label="Menu">
        <div className="brand">
          <span className="logo" aria-hidden="true">T</span>
          <strong>Tutor</strong>
          <button type="button" className="icon-btn close" aria-label="Close the menu" onClick={() => setOpen(false)}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <button type="button" className="new" onClick={() => choose(null)}>
          <Plus size={16} strokeWidth={1.5} aria-hidden="true" /> New conversation
        </button>
        <nav aria-label="Conversations" className="convos">
          <ul>
            {conversations.map((c) => (
              <li key={c.id}>
                <button type="button" className={c.id === activeId ? 'active' : ''} aria-current={c.id === activeId ? 'page' : undefined} onClick={() => choose(c.id)} title={c.title}>
                  {c.title}
                </button>
              </li>
            ))}
            {conversations.length === 0 && <li className="muted small-note">Your conversations will appear here.</li>}
          </ul>
        </nav>
        <nav aria-label="More" className="places">
          <a href="#/profile"><Brain size={16} strokeWidth={1.5} aria-hidden="true" /> What the tutor knows about me</a>
          <a href="#/boards" className="wide-only"><LayoutGrid size={16} strokeWidth={1.5} aria-hidden="true" /> Boards</a>
          <a href="#/review"><BookOpenCheck size={16} strokeWidth={1.5} aria-hidden="true" /> Review</a>
          <a href="#/library"><Library size={16} strokeWidth={1.5} aria-hidden="true" /> Materials library</a>
          <a href="#/gallery"><FlaskConical size={16} strokeWidth={1.5} aria-hidden="true" /> Visual lab</a>
        </nav>
        <div className="foot">
          <p className={connected ? 'status ok' : 'status down'} role="status">
            <span className="dot-status" aria-hidden="true" /> {connected ? 'Connected' : 'Reconnecting…'}
          </p>
          <div className="theme" role="group" aria-label="Colours">
            {THEMES.map(({ id, label, icon: Icon }) => (
              <button key={id} type="button" className="icon-btn" aria-label={label} title={label} aria-pressed={theme === id} onClick={() => setTheme(id)}>
                <Icon size={15} aria-hidden="true" />
              </button>
            ))}
          </div>
        </div>
      </aside>
    </>
  )
}
