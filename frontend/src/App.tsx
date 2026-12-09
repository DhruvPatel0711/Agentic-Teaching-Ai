import { Segmented } from './ui/Segmented'
import { AtSign, LayoutGrid, Library, PenLine, MessageSquare, PanelLeft, PanelRight, Rows3 } from 'lucide-react'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Activity } from './chat/Activity'
import { Cards } from './chat/Cards'
import { Composer } from './chat/Composer'
import type { DocumentInfo } from './chat/socket'
import { MAX_PICTURES, shrink, type Attached } from './chat/images'
import { isPicture, useImports } from './chat/imports'
import { Markdown } from './chat/Markdown'
import { MessageActions } from './chat/MessageActions'
import { saveLesson, type ChatMessage, type Source } from './chat/socket'
import { Starters } from './chat/Starters'
import { VisualFrame } from './chat/VisualFrame'
import { SketchPad } from './chat/SketchPad'
import { useWide } from './ui/useWide'
import { ReviewOffer } from './review/Review'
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
  const [layout, setLayoutState] = useState<'left' | 'right' | 'chat'>(() => (localStorage.getItem('tutor-visual-layout') as 'left' | 'right' | 'chat') || 'right')
  const setLayout = (l: 'left' | 'right' | 'chat') => { localStorage.setItem('tutor-visual-layout', l); setLayoutState(l) }
  const [picked, setPicked] = useState<string | null>(null)
  const [focus, setFocus] = useState<DocumentInfo[]>([]) // files picked with @ for the next message
  const [sketch, setSketch] = useState<{ background?: string; replace?: number } | null>(null)
  const wide = useWide()
  const toBoard = async () => {
    setBoardError(null)
    const id = chat.activeId ?? (await chat.ensureConversation())
    const r = await fetch(`/api/conversations/${id}/board`, { method: 'POST' })
    if (!r.ok) return setBoardError('This chat could not open as a board. Try again in a moment.')
    location.hash = `#/board/${(await r.json()).id}`
  }

  const lastLesson = chat.messages.findLast((m) => m.lesson)
  // a chat with a visual splits 2:3, the visual on the larger side; the picker moves it or turns the split off
  const shown = (picked && chat.messages.find((m) => m.id === picked && m.lesson)) || lastLesson
  const split = wide && !!shown && layout !== 'chat'
  const visual = (m: (typeof chat.messages)[number]) => (
    <ErrorBoundary what="This visual">
      <VisualFrame className={split ? 'in-pane' : ''} onDraw={(still) => setSketch({ background: still })}>
        <SceneBody
          resumeKey={`lesson-step:${m.id}`}
          scene={m.lesson!}
          pointAt={m === lastLesson ? chat.pointer : null}
          detour={m === lastLesson ? chat.detour : null}
          onLessonChange={(s) => void saveLesson(m.id, s)}
        />
      </VisualFrame>
    </ErrorBoundary>
  )
  const lastAsked = chat.messages.findLast((m) => m.role === 'user')?.content
  const waiting = chat.streaming && chat.messages.at(-1)?.role !== 'assistant'

  const submit = () => {
    const text = draft.trim() || (pictures.length ? 'Please look at this picture and help me with it.' : '')
    if (!text || chat.streaming) return
    // say what was drawn, so a model that misses the marks still knows to look for them
    const marks = pictures.map((p, i) => (p.marks ? `picture ${i + 1}: ${p.marks}` : '')).filter(Boolean)
    const said = marks.length ? `${text}\n\n(I drew on the picture to show what I mean: ${marks.join('; ')}.)` : text
    chat.send(said, pictures.map(({ mime, data }) => ({ mime, data })), focus.map((d) => d.id))
    setDraft('')
    setFocus([])
    setPictures([])
    setPictureError(null)
  }

  return (
    <div className={`app${split ? ` split visual-${layout}` : ''}`}>
      <main className="chat">
        <div className="chat-bar">
          {chat.activeId && (
            <Segmented label="View" value="chat" onChange={() => void toBoard()}
              options={[{ id: 'chat', label: 'Chat', icon: MessageSquare }, { id: 'board', label: 'Board', icon: LayoutGrid, className: 'wide-only', disabled: chat.streaming }]} />
          )}
          {wide && shown && (
            <Segmented label="Layout" value={layout} onChange={setLayout}
              options={[{ id: 'left', label: 'Visual left', icon: PanelLeft }, { id: 'right', label: 'Visual right', icon: PanelRight }, { id: 'chat', label: 'Chat only', icon: Rows3 }]} />
          )}
          {!chat.connected && <span className="muted conn" role="status">Reconnecting…</span>}
          {boardError && <span className="error" role="alert">{boardError}</span>}
        </div>
        <div className="messages" aria-live="polite">
          {chat.messages.length === 0 && <><ReviewOffer /><Starters disabled={chat.streaming} onPick={chat.send} /></>}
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
              {m.lesson && m.id !== 'streaming' && !split && <LessonShare scene={m.lesson} />}
              {m.lesson && (split && m === shown ? (
                <p className="visual-elsewhere muted">This visual is open {layout === 'left' ? 'on the left' : 'on the right'}.</p>
              ) : split ? (
                <button type="button" className="chip-btn" onClick={() => setPicked(m.id)}>Open this visual {layout === 'left' ? 'on the left' : 'on the right'}</button>
              ) : visual(m))}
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
          focus={focus} onFocus={setFocus}
          menu={[
            { id: 'ask-file', label: 'Ask about a file', hint: 'or type @ in the message', icon: AtSign, onSelect: () => setDraft((d) => `${d}${d && !d.endsWith(' ') ? ' ' : ''}@`) },
            { id: 'materials', label: 'Materials', hint: 'what the tutor can read', icon: Library, onSelect: () => setShowMaterials(true) },
            { id: 'sketch', label: 'Sketch', hint: 'draw something and ask about it', icon: PenLine, onSelect: () => setSketch({}) },
          ]}
          onDrawOn={(i) => setSketch({ background: pictures[i].url, replace: i })}
          tools={chat.activeId && materialCount > 0 ? (
            <button type="button" className="attach materials-btn" aria-label={`Materials, ${materialCount}`} aria-expanded={showMaterials} title="This chat's materials: what the tutor can read and cite" onClick={() => setShowMaterials((v) => !v)}>
              <Library size={16} aria-hidden="true" /><span>{materialCount}</span>
            </button>
          ) : null}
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
      {split && shown && <aside className="visual-pane" aria-label="Visual">{shown.lesson && <LessonShare scene={shown.lesson} />}{visual(shown)}</aside>}
      {sketch && (
        <SketchPad background={sketch.background} onCancel={() => setSketch(null)}
          onDone={(pic, marks) => {
            const done = { ...pic, marks: marks || undefined }
            setPictures((p) => (sketch.replace !== undefined ? p.map((x, i) => (i === sketch.replace ? done : x)) : [...p, done].slice(-MAX_PICTURES)))
            setSketch(null)
          }} />
      )}
      {showMaterials && <Materials conversationId={chat.activeId} ensure={chat.ensureConversation} onClose={() => setShowMaterials(false)} onCount={setMaterialCount} />}
      <SelectionAsk onAsk={(quote) => {
        setDraft((d) => withQuote(quote, d) + '\n\n')
        window.setTimeout(() => document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message"]')?.focus(), 0)
      }} />
      {cited && <PassageViewer source={cited} onClose={() => setCited(null)} />}
    </div>
  )
}
