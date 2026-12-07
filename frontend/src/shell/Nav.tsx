import { BookOpenCheck, FlaskConical, LayoutGrid, Library, Menu, MessageSquare, Monitor, Moon, PanelLeftClose, PanelLeftOpen, Plus, Sun, UserRound, X } from 'lucide-react'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { useTheme, type Theme } from '../ui/theme'
import { chatHref, chatIdFrom, useChats } from './chats'

const THEMES: { id: Theme; label: string; icon: typeof Sun }[] = [
  { id: 'system', label: 'Match my computer', icon: Monitor },
  { id: 'light', label: 'Light', icon: Sun },
  { id: 'dark', label: 'Dark', icon: Moon },
]

const PLACES = [
  { href: '#/boards', label: 'Boards', icon: LayoutGrid, match: ['#/boards', '#/board/'], wide: true },
  { href: '#/gallery', label: 'Scenes', icon: FlaskConical, match: ['#/gallery', '#/lab'] },
  { href: '#/library', label: 'Library', icon: Library, match: ['#/library'] },
  { href: '#/review', label: 'Review', icon: BookOpenCheck, match: ['#/review'] },
  { href: '#/profile', label: 'Personalization', icon: UserRound, match: ['#/profile'] },
]

const KEY = 'nav-collapsed'
const useHash = () => useSyncExternalStore((fn) => { addEventListener('hashchange', fn); return () => removeEventListener('hashchange', fn) }, () => location.hash)

/** The floating navbar on every page. Wide screens: a panel that folds to an icon rail. Phones: a drawer. */
export function Nav() {
  const hash = useHash()
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(KEY) === '1')
  const [open, setOpen] = useState(false) // the phone drawer
  const [theme, setTheme] = useTheme()
  const { list, refresh } = useChats()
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
          <a className="nav-brand" href="#/" title="Tutor"><span className="logo" aria-hidden="true">T</span>{wide && <strong>Tutor</strong>}</a>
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
            <h2>Recent</h2>
            <ul aria-label="Chats">
              {list.slice(0, 40).map((c) => (
                <li key={c.id}><a href={chatHref(c.id)} title={c.title} aria-current={c.id === active ? 'page' : undefined}>{c.title}</a></li>
              ))}
              {list.length === 0 && <li className="muted small-note">Your chats will appear here.</li>}
            </ul>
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
