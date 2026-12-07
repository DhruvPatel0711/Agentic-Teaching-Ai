import { ArrowUp, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

/** The one place to ask: a bar over the board. Selected blocks are what the question is about. */
export function CommandBar({ onAsk, onClose, selected, busy }: { onAsk: (q: string) => Promise<boolean>; onClose: () => void; selected: number; busy: boolean }) {
  const [text, setText] = useState('')
  const [failed, setFailed] = useState(false)
  const box = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { box.current?.focus() }, [])
  const send = async () => {
    const q = text.trim()
    if (!q || busy) return
    setFailed(false)
    if (!(await onAsk(q))) setFailed(true)
  }
  return (
    <div className="command-bar" role="dialog" aria-label="Ask the tutor">
      <p className="command-hint muted">
        {selected > 0 ? `About the ${selected} selected block${selected === 1 ? '' : 's'}` : 'About what is in view'} · Enter to ask · Esc to close
      </p>
      <form onSubmit={(e) => { e.preventDefault(); void send() }}>
        <textarea ref={box} rows={1} value={text} aria-label="Ask the tutor" placeholder="Ask anything, or ask to change the board"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onClose()
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send() }
          }} />
        <button type="submit" className="send" aria-label={busy ? 'Waiting for the answer' : 'Ask'} disabled={busy || !text.trim()}><ArrowUp size={18} aria-hidden="true" /></button>
        <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><X size={16} aria-hidden="true" /></button>
      </form>
      {failed && <p className="hint warn" role="alert">Not connected to the tutor yet. Try again in a moment.</p>}
    </div>
  )
}
