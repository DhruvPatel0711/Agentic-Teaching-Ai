import { RotateCcw, X } from 'lucide-react'
import { create } from 'zustand'

type Toast = { id: string; text: string; undo?: () => void }
const useToasts = create<{ toasts: Toast[] }>(() => ({ toasts: [] }))
const drop = (id: string) => useToasts.setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }))

export const UNDO_SECONDS = 6

/** A short message at the bottom of the screen, with Undo when one is given. */
export function toast(text: string, undo?: () => void, seconds = UNDO_SECONDS) {
  const id = crypto.randomUUID()
  useToasts.setState((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, undo }] }))
  window.setTimeout(() => drop(id), seconds * 1000)
  return id
}

/** Delete at once, with Undo: the item leaves the screen now and the server is told only when the
 *  toast is gone, so Undo is real. `restore` puts it back (usually: load the list again).
 *  shortcut: a delete still waiting when the tab is closed never happens (the item stays), which
 *  fails safe; send it on pagehide if that ever matters. */
export function deleteWithUndo(text: string, hide: () => void, restore: () => void, commit: () => Promise<unknown>) {
  hide()
  let undone = false
  const id = toast(text, () => { undone = true; drop(id); restore() })
  window.setTimeout(() => {
    if (undone) return
    commit().catch(() => { restore(); toast('That could not be deleted. It is back.') })
  }, UNDO_SECONDS * 1000)
}

export function Toaster() {
  const toasts = useToasts((s) => s.toasts)
  if (!toasts.length) return null
  return (
    <ol className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <li key={t.id} className="toast" role="status">
          <span>{t.text}</span>
          {t.undo && <button type="button" className="toast-undo" onClick={t.undo}><RotateCcw size={14} aria-hidden="true" /> Undo</button>}
          <button type="button" className="toast-x" aria-label="Dismiss" onClick={() => drop(t.id)}><X size={14} aria-hidden="true" /></button>
        </li>
      ))}
    </ol>
  )
}
