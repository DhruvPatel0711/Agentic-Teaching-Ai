import { Maximize2, Minimize2 } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/** A visual that can come to the centre of the screen: double-click it, the expand button or F; Esc puts it back. */
export function VisualFrame({ children, className = '' }: { children: ReactNode; className?: string }) {
  const [focused, setFocused] = useState(false)
  useEffect(() => {
    if (!focused) return
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setFocused(false) }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [focused])
  const toggle = (
    <button type="button" className="icon-btn visual-expand" aria-label={focused ? 'Put the visual back' : 'Bring the visual to the centre'} title={focused ? 'Back (Esc)' : 'Centre (double-click)'} onClick={() => setFocused((v) => !v)}>
      {focused ? <Minimize2 size={16} aria-hidden="true" /> : <Maximize2 size={16} aria-hidden="true" />}
    </button>
  )
  const body = (
    <div className={`visual-frame ${className}${focused ? ' focused' : ''}`}
      onDoubleClick={(e) => { if (!(e.target as HTMLElement).closest('button, input, select, textarea, a')) setFocused((v) => !v) }}
      onKeyDown={(e) => { if (e.key === 'f' && !(e.target as HTMLElement).closest('input, textarea')) setFocused(true) }}>
      <div className="visual-tools">{toggle}</div>
      {children}
    </div>
  )
  if (!focused) return body
  return (
    <>
      <div className={`visual-frame-placeholder ${className}`} aria-hidden="true" />
      {createPortal(
        <div className="visual-focus" role="dialog" aria-modal="true" aria-label="Visual" onClick={(e) => { if (e.target === e.currentTarget) setFocused(false) }}>{body}</div>,
        document.body,
      )}
    </>
  )
}
