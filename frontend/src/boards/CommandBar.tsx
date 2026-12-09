import { ArrowUp, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { withQuote } from '../ui/SelectionAsk'

/** The one place to ask: a bar over the board. Selected blocks are what the question is about. */
export const COMMANDS = [
  { name: 'note', hint: 'add a note (text after it is the note)' },
  { name: 'frame', hint: 'frame around the selected blocks' },
  { name: 'visual', hint: 'add a visual' },
  { name: 'picture', hint: 'add a picture' },
  { name: 'material', hint: 'add a file from the library' },
  { name: 'find', hint: 'find a block and jump to it' },
] as const

export function CommandBar({ onAsk, onClose, selected, busy, quote, onDropQuote, onCommand, findBlocks, onJump }: {
  onAsk: (q: string) => Promise<boolean>; onClose: () => void; selected: number; busy: boolean; quote?: string | null; onDropQuote?: () => void
  onCommand?: (name: string, arg: string) => void
  findBlocks?: (text: string) => { id: string; title: string; type: string }[]
  onJump?: (id: string) => void
}) {
  const [text, setText] = useState('')
  const [failed, setFailed] = useState(false)
  const box = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { box.current?.focus() }, [])
  const slash = !quote && text.startsWith('/') ? /^\/(\w*)\s?(.*)$/s.exec(text) : null
  const command = slash ? COMMANDS.find((c) => c.name === (slash[1] === 'scene' ? 'visual' : slash[1])) : undefined // /scene still works
  const matches = command?.name === 'find' && findBlocks ? findBlocks(slash![2]) : []
  const send = async () => {
    if (slash) {
      if (command?.name === 'find') { if (matches[0]) onJump?.(matches[0].id); return }
      if (command) onCommand?.(command.name, slash[2].trim())
      return
    }
    const q = quote ? withQuote(quote, text) : text.trim()
    if (!q || busy) return
    setFailed(false)
    if (!(await onAsk(q))) setFailed(true)
  }
  return (
    <div className="command-bar" role="dialog" aria-label="Ask the tutor">
      <p className="command-hint muted">
        {selected > 0 ? `About the ${selected} selected block${selected === 1 ? '' : 's'}` : 'About what is in view'} · Enter to ask · / for commands · Esc to close
      </p>
      {quote && (
        <div className="quote-chip">
          <span>{quote}</span>
          <button type="button" aria-label="Remove the quote" onClick={onDropQuote}><X size={14} aria-hidden="true" /></button>
        </div>
      )}
      <form onSubmit={(e) => { e.preventDefault(); void send() }}>
        <textarea ref={box} rows={1} value={text} aria-label="Ask the tutor" placeholder={quote ? 'What do you want to know about it?' : 'Ask anything, or ask to change the board'}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onClose()
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send() }
          }} />
        <button type="submit" className="send" aria-label={busy ? 'Waiting for the answer' : 'Ask'} disabled={(busy && !slash) || (!text.trim() && !quote)}><ArrowUp size={18} aria-hidden="true" /></button>
        <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><X size={16} aria-hidden="true" /></button>
      </form>
      {slash && !command && (
        <ul className="command-list" aria-label="Commands">
          {COMMANDS.filter((c) => c.name.startsWith(slash[1])).map((c) => (
            <li key={c.name}><button type="button" onClick={() => setText(`/${c.name} `)}><strong>/{c.name}</strong> <span className="muted">{c.hint}</span></button></li>
          ))}
        </ul>
      )}
      {matches.length > 0 && (
        <ul className="command-list" aria-label="Matching blocks">
          {matches.map((m) => <li key={m.id}><button type="button" onClick={() => onJump?.(m.id)}><span className="muted">{m.type}</span> {m.title}</button></li>)}
        </ul>
      )}
      {failed && <p className="hint warn" role="alert">Not connected to the tutor yet. Try again in a moment.</p>}
    </div>
  )
}
