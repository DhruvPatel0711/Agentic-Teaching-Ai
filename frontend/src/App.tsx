import { LayoutGrid, Library, MessageSquare } from 'lucide-react'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Activity } from './chat/Activity'
import { Cards } from './chat/Cards'
import { Composer } from './chat/Composer'
import { MAX_PICTURES, shrink, type Attached } from './chat/images'
import { isPicture, useImports } from './chat/imports'
import { Markdown } from './chat/Markdown'
import { MessageActions } from './chat/MessageActions'
import { saveLesson, type ChatMessage, type Source } from './chat/socket'
import { Starters } from './chat/Starters'
import { useChat } from './chat/useChat'
import { SceneBody } from './lab/SceneBody'
import { ShareBar } from './lab/ShareBar'
import { Materials } from './materials/Materials'
import { PassageViewer } from './materials/PassageViewer'
import { chatIdFrom } from './shell/chats'
import { SelectionAsk, withQuote } from './ui/SelectionAsk'
import { ErrorNote } from './ui/ErrorNote'
import { ErrorBoundary } from './ui/ErrorBoundary'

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
  const [pictures, setPictures] = useState<Attached[]>([])
  const [pictureError, setPictureError] = useState<string | null>(null)
  const [showMaterials, setShowMaterials] = useState(false)
  const [materialCount, setMaterialCount] = useState(0)
  const bottom = useRef<HTMLDivElement>(null)
  const imports = useImports(chat.ensureConversation)

  useEffect(() => {
    // the home screen starts at the top; a conversation follows the newest message
    if (chat.messages.length > 0) bottom.current?.scrollIntoView({ block: 'end' })
  }, [chat.messages, chat.status])

  // the address says which chat is open: #/c/<id>, or #/ for a new one
  const hash = useSyncExternalStore((fn) => { addEventListener('hashchange', fn); return () => removeEventListener('hashchange', fn) }, () => location.hash)
  const wanted = chatIdFrom(hash)
  useEffect(() => {
    void chat.open(wanted)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted])
  const [boardError, setBoardError] = useState<string | null>(null)
  const toBoard = async () => {
    setBoardError(null)
    const id = chat.activeId ?? (await chat.ensureConversation())
    const r = await fetch(`/api/conversations/${id}/board`, { method: 'POST' })
    if (!r.ok) return setBoardError('This chat could not open as a board. Try again in a moment.')
    location.hash = `#/board/${(await r.json()).id}`
  }

  const lastLesson = chat.messages.findLast((m) => m.lesson)
  const lastAsked = chat.messages.findLast((m) => m.role === 'user')?.content
  const waiting = chat.streaming && chat.messages.at(-1)?.role !== 'assistant'

  const submit = () => {
    const text = draft.trim() || (pictures.length ? 'Please look at this picture and help me with it.' : '')
    if (!text || chat.streaming) return
    chat.send(text, pictures.map(({ mime, data }) => ({ mime, data })))
    setDraft('')
    setPictures([])
    setPictureError(null)
  }

  return (
    <div className="app">
      <main className="chat">
        <div className="chat-bar">
          {chat.activeId && (
            <div className="view-switch" role="group" aria-label="View">
              <button type="button" aria-pressed="true"><MessageSquare size={14} aria-hidden="true" /> Chat</button>
              <button type="button" className="wide-only" aria-pressed="false" disabled={chat.streaming} onClick={() => void toBoard()}><LayoutGrid size={14} aria-hidden="true" /> Board</button>
            </div>
          )}
          {!chat.connected && <span className="muted conn" role="status">Reconnecting…</span>}
          {boardError && <span className="error" role="alert">{boardError}</span>}
        </div>
        <div className="messages" aria-live="polite">
          {chat.messages.length === 0 && <Starters disabled={chat.streaming} onPick={chat.send} />}
          {chat.messages.map((m) => (
            <article key={m.id} className={`msg ${m.role}`}>
              {m.role === 'assistant' ? (
                <>
                  {((m.activity?.length ?? 0) > 0 || m.fallback_used) && <Activity steps={[...(m.activity ?? []), ...(m.fallback_used ? [{ agent: 'tutor', text: `Answered by ${m.model}: the first model was busy` }] : [])]} />}
                  <div data-askable><Markdown text={m.content} sources={m.sources} onCite={setCited} /></div>
                </>
              ) : (
                <>
                  {m.images && m.images.length > 0 && (
                    <div className="sent-pictures">{m.images.map((im, i) => <img key={i} src={`data:${im.mime};base64,${im.data}`} alt={`Picture you attached ${i + 1}`} />)}</div>
                  )}
                  <p>{m.content}</p>
                </>
              )}
              {m.lesson && m.id !== 'streaming' && <LessonShare scene={m.lesson} />}
              {m.lesson && (
                <ErrorBoundary what="This visual">
                <SceneBody
                  resumeKey={`lesson-step:${m.id}`}
                  scene={m.lesson}
                  pointAt={m === lastLesson ? chat.pointer : null}
                  detour={m === lastLesson ? chat.detour : null}
                  onLessonChange={(s) => void saveLesson(m.id, s)}
                />
                </ErrorBoundary>
              )}
              {m.cards && m.cards.length > 0 && (
                <Cards cards={m.cards} conversationId={chat.activeId} busy={chat.streaming} onAsk={chat.send} onChange={(c) => chat.updateCard(m.id, c)} />
              )}
              {m.role === 'assistant' && m.id !== 'streaming' && (
                <MessageActions text={m.content} canShow={!m.lesson} busy={chat.streaming} onAsk={chat.send} onShow={() => chat.send('Show me that as an interactive visual.')} />
              )}
            </article>
          ))}
          {waiting && (
            <div className="typing" role="status" aria-label={chat.status ?? 'The tutor is thinking'}>
              <span className="dots" aria-hidden="true"><i /><i /><i /></span>
              <span className="muted">{chat.status ?? 'Thinking…'}</span>
            </div>
          )}
          {!waiting && chat.status && <p className="muted msg">{chat.status}</p>}
          {chat.error && <ErrorNote message={chat.error} onRetry={lastAsked && !chat.streaming ? () => chat.send(lastAsked) : undefined} />}
          <div ref={bottom} />
        </div>

        <Composer value={draft} onChange={setDraft} onSend={submit} busy={chat.streaming} pictures={pictures} pictureError={pictureError}
          onRemovePicture={(i) => setPictures((p) => p.filter((_, j) => j !== i))}
          imports={imports.items} onDismissImport={imports.dismiss}
          tools={
            <button type="button" className="attach materials-btn" aria-label={`Materials${chat.activeId && materialCount > 0 ? `, ${materialCount}` : ''}`} aria-expanded={showMaterials} title="This chat's materials: what the tutor can read and cite" onClick={() => setShowMaterials((v) => !v)}>
              <Library size={18} aria-hidden="true" /><span>Materials{chat.activeId && materialCount > 0 ? ` · ${materialCount}` : ''}</span>
            </button>
          }
          onFiles={(files) => {
            setPictureError(null)
            // pictures go to the model with the message (up to three); everything else is read into this chat's materials
            const pics = files.filter(isPicture)
            const room = MAX_PICTURES - pictures.length
            const rest = [...files.filter((f) => !isPicture(f)), ...pics.slice(Math.max(room, 0))]
            if (pics.length && room > 0) {
              void Promise.all(pics.slice(0, room).map(shrink))
                .then((added) => setPictures((p) => [...p, ...added].slice(0, MAX_PICTURES)))
                .catch((e) => setPictureError(e instanceof Error ? e.message : String(e)))
            }
            if (rest.length) void imports.add(rest).catch((e) => setPictureError(e instanceof Error ? e.message : String(e)))
          }} />
      </main>
      {showMaterials && <Materials conversationId={chat.activeId} ensure={chat.ensureConversation} onClose={() => setShowMaterials(false)} onCount={setMaterialCount} />}
      <SelectionAsk onAsk={(quote) => {
        setDraft((d) => withQuote(quote, d) + '\n\n')
        window.setTimeout(() => document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message"]')?.focus(), 0)
      }} />
      {cited && <PassageViewer source={cited} onClose={() => setCited(null)} />}
    </div>
  )
}
