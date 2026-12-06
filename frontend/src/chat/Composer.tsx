import { ArrowUp } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { MicButton } from './MicButton'

/** The message box: grows with what you type, Enter sends, "/" jumps to it from anywhere. */
export function Composer({
  value,
  onChange,
  onSend,
  busy,
}: {
  value: string
  onChange: (v: string) => void
  onSend: () => void
  busy: boolean
}) {
  const box = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`
  }, [value])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (e.key === '/' && tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
        e.preventDefault()
        box.current?.focus()
      }
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="composer-wrap">
    <form
      className="composer"
      onSubmit={(e) => {
        e.preventDefault()
        onSend()
      }}
    >
      <textarea
        ref={box}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            onSend()
          }
        }}
        placeholder="Ask anything"
        rows={1}
        aria-label="Message"
      />
      <MicButton disabled={busy} onText={(t) => onChange(value ? `${value} ${t}` : t)} />
      <button type="submit" className="send" aria-label={busy ? 'Waiting for the answer' : 'Send'} title="Send" disabled={busy || !value.trim()}>
        <ArrowUp size={18} aria-hidden="true" />
      </button>
    </form>
    <p className="keys" aria-hidden="true"><kbd>Enter</kbd> send <kbd>Shift</kbd><kbd>Enter</kbd> new line <kbd>/</kbd> focus</p>
    </div>
  )
}
