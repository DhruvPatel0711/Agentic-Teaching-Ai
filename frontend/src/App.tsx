import { useEffect, useRef, useState } from 'react'
import { Markdown } from './chat/Markdown'
import { saveLesson, type Source } from './chat/socket'
import { useChat } from './chat/useChat'
import { Activity } from './chat/Activity'
import { MicButton } from './chat/MicButton'
import { ReadAloud } from './chat/ReadAloud'
import { SceneBody } from './lab/SceneBody'
import { Materials } from './materials/Materials'
import { PassageViewer } from './materials/PassageViewer'

export default function App() {
  const chat = useChat()
  const [draft, setDraft] = useState('')
  const [cited, setCited] = useState<Source | null>(null)
  const bottom = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' })
  }, [chat.messages])

  const lastLesson = chat.messages.findLast((m) => m.lesson)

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
        <a className="lab-link" href="#/profile">What the tutor knows about me</a>
        <a className="lab-link" href="#/lab">Visual lab: queues</a>
        <Materials />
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
              {m.role === 'assistant' ? (
                <Markdown text={m.content} sources={m.sources} onCite={setCited} />
              ) : (
                <p>{m.content}</p>
              )}
              {m.lesson && <SceneBody resumeKey={`lesson-step:${m.id}`} scene={m.lesson} pointAt={m === lastLesson ? chat.pointer : null} detour={m === lastLesson ? chat.detour : null} onLessonChange={(s) => void saveLesson(m.id, s)} />}
              {m.activity && m.activity.length > 0 && <Activity steps={m.activity} />}
              {m.role === 'assistant' && m.id !== 'streaming' && <ReadAloud text={m.content} />}
              {m.role === 'assistant' && !m.lesson && m.id !== 'streaming' && (
                <button
                  type="button"
                  className="link-button"
                  disabled={chat.streaming}
                  onClick={() => chat.send('Show me that as an animated lesson.')}
                >
                  Show as animated lesson
                </button>
              )}
              {m.fallback_used && (
                <small className="badge">Answered by {m.model} (fallback)</small>
              )}
            </article>
          ))}
          {chat.status && <p className="muted msg">{chat.status}</p>}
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
          <MicButton disabled={chat.streaming} onText={(t) => setDraft((d) => (d ? d + ' ' : '') + t)} />
          <button type="submit" disabled={chat.streaming || !draft.trim()}>
            {chat.streaming ? '…' : 'Send'}
          </button>
        </form>
      </main>
      {cited && <PassageViewer source={cited} onClose={() => setCited(null)} />}
    </div>
  )
}
