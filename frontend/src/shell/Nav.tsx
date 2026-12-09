import { Search, FlaskConical, LayoutGrid, Library, Menu, MessageSquare, Monitor, Moon, PanelLeftClose, PanelLeftOpen, Plus, Sun, UserRound, X } from 'lucide-react'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { useTheme, type Theme } from '../ui/theme'
import { chatHref, chatIdFrom, groupChats, useChats } from './chats'

const THEMES: { id: Theme; label: string; icon: typeof Sun }[] = [
  { id: 'system', label: 'Match my computer', icon: Monitor },
  { id: 'light', label: 'Light', icon: Sun },
  { id: 'dark', label: 'Dark', icon: Moon },
]

const PLACES = [
  { href: '#/boards', label: 'Boards', icon: LayoutGrid, match: ['#/boards', '#/board/'], wide: true },
  { href: '#/gallery', label: 'Visuals', icon: FlaskConical, match: ['#/gallery', '#/lab'] },
  { href: '#/library', label: 'Library', icon: Library, match: ['#/library'] },
  { href: '#/profile', label: 'Personalization', icon: UserRound, match: ['#/profile'] },
]

const KEY = 'nav-collapsed'
const useHash = () => useSyncExternalStore((fn) => { addEventListener('hashchange', fn); return () => removeEventListener('hashchange', fn) }, () => location.hash)

/** The floating navbar on every page. Wide screens: a panel that folds to an icon rail. Phones: a drawer. */
/** Aurora's mark: dawn light rising over the horizon, drawn in the text colour of the tile it sits on. */
export function AuroraMark({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="4 6 24 22" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round">
      <path d="M6 21a10 10 0 0 1 20 0" />
      <path d="M10.5 21a5.5 5.5 0 0 1 11 0" />
      <path d="M5 25h22" />
    </svg>
  )
}

export function Nav() {
  const hash = useHash()
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(KEY) === '1')
  const [open, setOpen] = useState(false) // the phone drawer
  const [theme, setTheme] = useTheme()
  const { list, refresh, answering } = useChats()
  const [query, setQuery] = useState('')
  const groups = groupChats(list, query)
  const active = chatIdFrom(hash)
  const onChat = hash.startsWith('#/c/')

  useEffect(() => { refresh() }, [refresh, hash]) // also catches a backend that was still starting
  useEffect(() => {
    localStorage.setItem(KEY, collapsed ? '1' : '0')
    document.documentElement.dataset.nav = collapsed ? 'rail' : 'panel'
  }, [collapsed])
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [open])

  const wide = !collapsed || open
  return (
    <>
      <button type="button" className="nav-open icon-btn" aria-label="Open the menu" aria-expanded={open} aria-controls="nav" onClick={() => setOpen(true)}>
        <Menu size={18} aria-hidden="true" />
      </button>
      {open && <div className="scrim" onClick={() => setOpen(false)} aria-hidden="true" />}
      <nav id="nav" className={`nav${wide ? '' : ' rail'}${open ? ' open' : ''}`} aria-label="Main" onClick={(e) => { if ((e.target as HTMLElement).closest('a')) setOpen(false) }}>
        <div className="nav-head">
          <a className="nav-brand" href="#/" title="Aurora"><span className="logo" aria-hidden="true"><AuroraMark /></span>{wide && <strong>Aurora</strong>}</a>
          <button type="button" className="icon-btn nav-fold" aria-label={collapsed ? 'Expand the menu' : 'Collapse the menu'} title={collapsed ? 'Expand' : 'Collapse'} onClick={() => setCollapsed((c) => !c)}>
            {collapsed ? <PanelLeftOpen size={16} aria-hidden="true" /> : <PanelLeftClose size={16} aria-hidden="true" />}
          </button>
          <button type="button" className="icon-btn nav-close" aria-label="Close the menu" onClick={() => setOpen(false)}><X size={18} aria-hidden="true" /></button>
        </div>
        <a className="nav-new" href="#/" title="New chat" aria-current={hash === '' || hash === '#/' ? 'page' : undefined}>
          <Plus size={16} aria-hidden="true" />{wide && <span>New chat</span>}
        </a>
        <ul className="nav-places">
          <li><a href={chatHref(active)} title="Chats" aria-current={onChat ? 'page' : undefined}><MessageSquare size={16} aria-hidden="true" />{wide && <span>Chats</span>}</a></li>
          {PLACES.map(({ href, label, icon: Icon, match, wide: wideOnly }) => (
            <li key={href} className={wideOnly ? 'wide-only' : undefined}>
              <a href={href} title={label} aria-current={match.some((m) => hash.startsWith(m)) ? 'page' : undefined}><Icon size={16} aria-hidden="true" />{wide && <span>{label}</span>}</a>
            </li>
          ))}
        </ul>
        {wide && (
          <div className="nav-chats">
            {list.length > 0 && (
              <label className="nav-search">
                <Search size={14} aria-hidden="true" />
                <span className="sr-only">Search chats</span>
                <input type="search" placeholder="Search chats" value={query} onChange={(e) => setQuery(e.target.value)} />
              </label>
            )}
            <div className="nav-chat-groups" role="group" aria-label="Chats">
              {groups.map((g) => (
                <section key={g.label} aria-label={g.label}>
                  <h2>{g.label}</h2>
                  <ul>
                    {g.chats.map((c) => (
                      <li key={c.id}>
                        <a href={chatHref(c.id)} title={c.title} aria-current={c.id === active ? 'page' : undefined}>
                          <span className="nav-chat-title">{c.title}</span>
                          {c.id === answering && <span className="spinner" role="status" aria-label="Answering" />}
                        </a>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
              {list.length === 0 && <p className="muted small-note">Your chats will appear here.</p>}
              {list.length > 0 && groups.length === 0 && <p className="muted small-note">No chat matches “{query}”.</p>}
            </div>
          </div>
        )}
        <div className="nav-foot">
          {wide ? (
            <div className="theme" role="group" aria-label="Colours">
              {THEMES.map(({ id, label, icon: Icon }) => (
                <button key={id} type="button" className="icon-btn" aria-label={label} title={label} aria-pressed={theme === id} onClick={() => setTheme(id)}><Icon size={15} aria-hidden="true" /></button>
              ))}
            </div>
          ) : (
            <button type="button" className="icon-btn" aria-label="Change colours" title="Colours" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
              {theme === 'dark' ? <Moon size={15} aria-hidden="true" /> : <Sun size={15} aria-hidden="true" />}
            </button>
          )}
        </div>
      </nav>
    </>
  )
}
