import { useEffect, useRef, useState } from 'react'
import { Markdown } from './chat/Markdown'
import { useChat } from './chat/useChat'

export default function App() {
  const chat = useChat()
  const [draft, setDraft] = useState('')
  const bottom = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' })
  }, [chat.messages])

  const submit = () => {
    const text = draft.trim()
    if (!text || chat.streaming) return
    chat.send(text)
    setDraft('')
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <button className="new" onClick={() => chat.open(null)}>
          New conversation
        </button>
        <ul>
          {chat.conversations.map((c) => (
            <li key={c.id}>
              <button
                className={c.id === chat.activeId ? 'active' : ''}
                onClick={() => chat.open(c.id)}
              >
                {c.title}
              </button>
            </li>
          ))}
        </ul>
        <p className={chat.connected ? 'status ok' : 'status down'}>
          {chat.connected ? 'Connected' : 'Reconnecting…'}
        </p>
      </aside>

      <main className="chat">
        <div className="messages" aria-live="polite">
          {chat.messages.length === 0 && (
            <p className="empty">Ask me anything you want to learn.</p>
          )}
          {chat.messages.map((m) => (
            <article key={m.id} className={`msg ${m.role}`}>
              {m.role === 'assistant' ? <Markdown text={m.content} /> : <p>{m.content}</p>}
              {m.fallback_used && (
                <small className="badge">Answered by {m.model} (fallback)</small>
              )}
            </article>
          ))}
          {chat.error && <p className="error" role="alert">{chat.error}</p>}
          <div ref={bottom} />
        </div>

        <form
          className="composer"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                submit()
              }
            }}
            placeholder="Type a question… (Enter to send, Shift+Enter for a new line)"
            rows={2}
            aria-label="Message"
          />
          <button type="submit" disabled={chat.streaming || !draft.trim()}>
            {chat.streaming ? '…' : 'Send'}
          </button>
        </form>
      </main>
    </div>
  )
}
