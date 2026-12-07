import { Paperclip } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Activity } from './chat/Activity'
import { Cards } from './chat/Cards'
import { Composer } from './chat/Composer'
import { Markdown } from './chat/Markdown'
import { MessageActions } from './chat/MessageActions'
import { saveLesson, type ChatMessage, type Source } from './chat/socket'
import { Starters } from './chat/Starters'
import { useChat } from './chat/useChat'
import { SceneBody } from './lab/SceneBody'
import { ShareBar } from './lab/ShareBar'
import { Materials } from './materials/Materials'
import { PassageViewer } from './materials/PassageViewer'
import { Sidebar } from './shell/Sidebar'

function LessonShare({ scene }: { scene: NonNullable<ChatMessage['lesson']> }) {
  const holder = useRef<HTMLElement | null>(null)
  // the picture comes from the lesson drawn just below this bar, inside the same message
  return (
    <div ref={(el) => { holder.current = el?.closest('article') ?? null }}>
      <ShareBar scene={scene} within={holder} />
    </div>
  )
}

export default function App() {
  const chat = useChat()
  const [draft, setDraft] = useState('')
  const [cited, setCited] = useState<Source | null>(null)
  const [showMaterials, setShowMaterials] = useState(false)
  const [materialCount, setMaterialCount] = useState(0)
  const bottom = useRef<HTMLDivElement>(null)

  useEffect(() => {
    // the home screen starts at the top; a conversation follows the newest message
    if (chat.messages.length > 0) bottom.current?.scrollIntoView({ block: 'end' })
  }, [chat.messages, chat.status])

  const lastLesson = chat.messages.findLast((m) => m.lesson)
  const waiting = chat.streaming && chat.messages.at(-1)?.role !== 'assistant'

  const submit = () => {
    const text = draft.trim()
    if (!text || chat.streaming) return
    chat.send(text)
    setDraft('')
  }

  return (
    <div className="app">
      <Sidebar conversations={chat.conversations} activeId={chat.activeId} connected={chat.connected} onOpen={(id) => void chat.open(id)} />

      <main className="chat">
        <div className="chat-bar">
          <button type="button" className="chip-btn" aria-expanded={showMaterials} onClick={() => setShowMaterials((v) => !v)}>
            <Paperclip size={14} aria-hidden="true" /> Materials{chat.activeId && materialCount > 0 ? ` · ${materialCount}` : ''}
          </button>
        </div>
        <div className="messages" aria-live="polite">
          {chat.messages.length === 0 && <Starters disabled={chat.streaming} onPick={chat.send} />}
          {chat.messages.map((m) => (
            <article key={m.id} className={`msg ${m.role}`}>
              {m.role === 'assistant' ? (
                <Markdown text={m.content} sources={m.sources} onCite={setCited} />
              ) : (
                <p>{m.content}</p>
              )}
              {m.lesson && m.id !== 'streaming' && <LessonShare scene={m.lesson} />}
              {m.lesson && (
                <SceneBody
                  resumeKey={`lesson-step:${m.id}`}
                  scene={m.lesson}
                  pointAt={m === lastLesson ? chat.pointer : null}
                  detour={m === lastLesson ? chat.detour : null}
                  onLessonChange={(s) => void saveLesson(m.id, s)}
                />
              )}
              {m.cards && m.cards.length > 0 && (
                <Cards cards={m.cards} conversationId={chat.activeId} busy={chat.streaming} onAsk={chat.send} onChange={(c) => chat.updateCard(m.id, c)} />
              )}
              {m.activity && m.activity.length > 0 && <Activity steps={m.activity} />}
              {m.role === 'assistant' && m.id !== 'streaming' && (
                <MessageActions text={m.content} canShow={!m.lesson} busy={chat.streaming} onAsk={chat.send} onShow={() => chat.send('Show me that as an interactive visual.')} />
              )}
              {m.fallback_used && <small className="badge">Answered by {m.model} (fallback)</small>}
            </article>
          ))}
          {waiting && (
            <div className="typing" role="status" aria-label={chat.status ?? 'The tutor is thinking'}>
              <span className="dots" aria-hidden="true"><i /><i /><i /></span>
              <span className="muted">{chat.status ?? 'Thinking…'}</span>
            </div>
          )}
          {!waiting && chat.status && <p className="muted msg">{chat.status}</p>}
          {chat.error && <p className="error" role="alert">{chat.error}</p>}
          <div ref={bottom} />
        </div>

        <Composer value={draft} onChange={setDraft} onSend={submit} busy={chat.streaming} />
      </main>
      {showMaterials && <Materials conversationId={chat.activeId} ensure={chat.ensureConversation} onClose={() => setShowMaterials(false)} onCount={setMaterialCount} />}
      {cited && <PassageViewer source={cited} onClose={() => setCited(null)} />}
    </div>
  )
}
