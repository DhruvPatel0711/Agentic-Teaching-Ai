import { Handle, NodeResizer, Position, useViewportStore, type Node, type NodeProps } from '@xyflow/react'
import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { FileText, GripHorizontal, Image as ImageIcon, Maximize2, StickyNote, Trash2, Clapperboard, HelpCircle, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Cards } from '../chat/Cards'
import { Markdown } from '../chat/Markdown'
import { ErrorNote } from '../ui/ErrorNote'
import type { Card } from '../chat/socket'
import type { Scene } from '../engine/schema/types.generated'
import { SceneBody } from '../lab/SceneBody'
import { stageStill } from '../lab/shareScene'
import { addBlocks, patchData, removeBlocks, useBoard } from './store'
import { newId, type Block, type BlockType } from './types'
import { ErrorBoundary } from '../ui/ErrorBoundary'

export type BlockNode = Node<{ block: Block; onFocus: (id: string) => void }, 'block'>

const LIVE_ZOOM = 0.55 // below this a stage scene is too small to use: a still picture stands in
const stills = new Map<string, string>()

const ICON: Partial<Record<BlockType, LucideIcon>> = { note: StickyNote, scene: Clapperboard, image: ImageIcon, material: FileText, quiz: HelpCircle }
const LABEL: Record<BlockType, string> = {
  note: 'Note', scene: 'Visual', quiz: 'Quiz', practice: 'Practice', choices: 'Choice', math: 'Maths', document: 'Document',
  file: 'File', material: 'Material', image: 'Picture', frame: 'Frame',
}

function edit(id: string, data: Record<string, unknown>, key?: string) {
  const { doc, commit } = useBoard.getState()
  commit(patchData(doc, id, data), key)
}

function title(block: Block): string {
  const d = block.data as Record<string, unknown>
  if (block.type === 'scene') return String((d.scene as Scene | undefined)?.metadata?.title ?? 'Scene')
  if (block.type === 'material' || block.type === 'image') return String(d.title ?? LABEL[block.type])
  if (block.type === 'note') return String(d.question ?? d.text ?? '').replace(/[#*_`>]/g, '').trim().split('\n')[0].slice(0, 60) || (d.role === 'answer' ? 'Answer' : 'Note')
  return LABEL[block.type]
}

/** A small menu at the pointer: right-click on a computer, long press on a touch screen. */
function BlockMenu({ at, items, onClose }: { at: { x: number; y: number }; items: { label: string; run: () => void; danger?: boolean }[]; onClose: () => void }) {
  const first = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    first.current?.focus()
    const close = (e: Event) => { if (!(e.target as HTMLElement).closest?.('.block-menu')) onClose() }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', key) }
  }, [onClose])
  // in a portal: inside the zoomed canvas, "fixed" would be relative to the moving board
  return createPortal(
    <div className="block-menu nodrag" role="menu" style={{ position: 'fixed', left: at.x, top: at.y }}>
      {items.map((it, i) => (
        <button key={it.label} ref={i === 0 ? first : undefined} type="button" role="menuitem" className={it.danger ? 'danger' : ''}
          onClick={() => { onClose(); it.run() }}>{it.label}</button>
      ))}
    </div>,
    document.body,
  )
}

/** Where connectors attach: out on the right, in on the left (drawing your own comes later). */
function Ends() {
  return (
    <>
      <Handle type="target" position={Position.Left} className="board-end" title="Drop a connector here" />
      <Handle type="source" position={Position.Right} className="board-end" title="Drag to connect to another block" />
    </>
  )
}

/** The frame every block shares: a drag strip with its kind and title, resize handles when selected. */
function Shell({ block, selected, children, actions, onFocus }: { block: Block; selected: boolean; children: ReactNode; actions?: ReactNode; onFocus?: (id: string) => void }) {
  const Icon = ICON[block.type] ?? StickyNote
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const press = useRef<number | undefined>(undefined)
  const openMenu = (x: number, y: number) => setMenu({ x, y })
  const duplicate = () => {
    const s = useBoard.getState()
    s.commit(addBlocks(s.doc, [{ ...block, id: newId(), x: block.x + 40, y: block.y + 40, by: 'user' }]))
  }
  const remove = () => { const s = useBoard.getState(); s.commit(removeBlocks(s.doc, new Set([block.id]))) }
  return (
    <div className={`board-block kind-${block.type}${selected ? ' is-selected' : ''}`} role="group" aria-label={`${LABEL[block.type]}: ${title(block)}`}>
      <NodeResizer isVisible={selected} minWidth={160} minHeight={80} lineClassName="board-resize-line" handleClassName="board-resize-handle" />
      <Ends />
      <header className="block-drag" title="Drag to move; right-click or long press for more"
        onContextMenu={(e) => { e.preventDefault(); openMenu(e.clientX, e.clientY) }}
        onPointerDown={(e) => {
          if (e.pointerType !== 'touch') return
          const { clientX, clientY } = e
          press.current = window.setTimeout(() => openMenu(clientX, clientY), 550) // long press, like a right click
        }}
        onPointerUp={() => window.clearTimeout(press.current)}
        onPointerMove={() => window.clearTimeout(press.current)}>
        <GripHorizontal size={14} aria-hidden="true" className="grip" />
        <Icon size={14} aria-hidden="true" />
        <span className="block-title">{title(block)}</span>
        {actions}
        <button type="button" className="block-btn nodrag" aria-label={`Delete ${LABEL[block.type].toLowerCase()}`} onClick={() => { const s = useBoard.getState(); s.commit(removeBlocks(s.doc, new Set([block.id]))) }}>
          <Trash2 size={13} aria-hidden="true" />
        </button>
      </header>
      {/* the wheel scrolls a block only once it is selected; otherwise it moves the board */}
      <div className={`block-body nodrag${selected ? ' nowheel' : ''}`} data-askable data-block={block.id}><ErrorBoundary what="This block">{children}</ErrorBoundary></div>
      {menu && (
        <BlockMenu at={menu} onClose={() => setMenu(null)} items={[
          { label: 'Ask about this block', run: () => window.dispatchEvent(new CustomEvent('board:ask-about', { detail: block.id })) },
          ...(block.type === 'scene' && onFocus ? [{ label: 'Open full screen', run: () => onFocus(block.id) }] : []),
          { label: 'Duplicate', run: duplicate },
          { label: 'Delete', run: remove, danger: true },
        ]} />
      )}
    </div>
  )
}

/** Tutor answers (and notes the tutor writes) are markdown with maths; Edit switches to plain text. */
function MarkdownNote({ block }: { block: Block }) {
  const [editing, setEditing] = useState(false)
  const text = String(block.data.text ?? '')
  const saw = block.data.saw as string[] | undefined
  if (editing) {
    return (
      <textarea className="note-markdown-edit" aria-label="Note text" autoFocus defaultValue={text}
        onChange={(e) => edit(block.id, { text: e.target.value }, `note:${block.id}`)} onBlur={() => setEditing(false)} />
    )
  }
  const question = block.data.question as string | undefined
  const steps = (block.data.steps as string[] | undefined) ?? []
  const error = block.data.error as string | undefined
  const streaming = block.status === 'streaming'
  const seen = saw ? `Saw the board outline and ${saw.length} block${saw.length === 1 ? '' : 's'} in full` : null
  return (
    <div className="note-markdown" onDoubleClick={() => !streaming && setEditing(true)}>
      {question && <p className="note-question">{question}</p>}
      {streaming && !text && <p className="note-thinking live" role="status"><span className="dots" aria-hidden="true"><i /><i /><i /></span> {steps.at(-1) ?? 'Thinking…'}</p>}
      {!streaming && (steps.length > 0 || seen) && (
        <details className="note-thinking">
          <summary>{steps.length ? `${steps.length} step${steps.length === 1 ? '' : 's'} behind this answer` : 'What the tutor looked at'}</summary>
          <ol>{steps.map((s, i) => <li key={i}>{s}</li>)}{seen && <li>{seen}</li>}</ol>
        </details>
      )}
      {text ? <Markdown text={text} /> : !streaming && !error && <p className="muted">Empty note</p>}
      {streaming && text && <span className="note-cursor" aria-hidden="true" />}
      {error && <ErrorNote message={error} onRetry={question ? () => window.dispatchEvent(new CustomEvent('board:retry', { detail: { id: block.id, question } })) : undefined} />}
    </div>
  )
}

function NoteBody({ block }: { block: Block }) {
  const saved = block.data.doc as object | undefined
  const editor = useEditor({
    extensions: [StarterKit],
    content: saved ?? (String(block.data.text ?? '') ? `<p>${String(block.data.text)}</p>` : ''),
    editorProps: { attributes: { 'aria-label': 'Note text', class: 'note-editor' } },
    onUpdate: ({ editor: e }) => edit(block.id, { doc: e.getJSON(), text: e.getText() }, `note:${block.id}`),
  })
  // undo and redo change the block from outside: show it, unless the learner is typing in it
  useEffect(() => {
    if (!editor || editor.isFocused || !saved) return
    if (JSON.stringify(editor.getJSON()) !== JSON.stringify(saved)) editor.commands.setContent(saved, { emitUpdate: false })
  }, [editor, saved])
  return <EditorContent editor={editor} />
}

function SceneBlockBody({ block }: { block: Block }) {
  const near = useViewportStore((s) => s.transform[2] >= LIVE_ZOOM)
  const body = useRef<HTMLDivElement>(null)
  const [still, setStill] = useState(stills.get(block.id) ?? null)
  const live = near || !still
  const [onScreen, setOnScreen] = useState(true)
  useEffect(() => {
    const el = body.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting), { threshold: 0.05 })
    io.observe(el)
    return () => io.disconnect()
  }, [live])
  useEffect(() => {
    if (!live || stills.has(block.id)) return
    const t = window.setTimeout(() => {
      if (body.current?.querySelector('svg.scene')) stageStill(body.current, 0.6).then((url) => { stills.set(block.id, url); setStill(url) }).catch(() => {})
    }, 900)
    return () => window.clearTimeout(t)
  }, [block.id, live])
  const scene = block.data.scene as Scene
  return live ? <div ref={body} className="block-scene"><SceneBody scene={scene} resumeKey={`board:${block.id}`} active={onScreen} /></div> : <img className="block-still" src={still!} alt={`${scene.metadata.title} (zoom in to play)`} />
}

function CardBody({ block }: { block: Block }) {
  const card = block.data.card as Card
  const conversation = useBoard((s) => s.info?.conversation_id ?? null)
  return <Cards cards={[card]} conversationId={conversation} busy={false} onAsk={() => {}} onChange={(c) => edit(block.id, { card: c })} />
}

/** A named area behind a group of blocks. */
function FrameView({ block, selected }: { block: Block; selected: boolean }) {
  return (
    <div className={`board-frame${selected ? ' is-selected' : ''}`} role="group" aria-label={`Frame: ${String(block.data.title ?? 'Frame')}`}>
      <NodeResizer isVisible={selected} minWidth={200} minHeight={120} lineClassName="board-resize-line" handleClassName="board-resize-handle" />
      <Ends />
      <header className="block-drag frame-title">
        <input className="frame-title-input nodrag" aria-label="Frame name" defaultValue={String(block.data.title ?? 'Frame')}
          onBlur={(e) => { if (e.target.value !== block.data.title) edit(block.id, { title: e.target.value || 'Frame' }) }}
          onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
      </header>
    </div>
  )
}

export function BlockView({ data, selected }: NodeProps<BlockNode>) {
  const { block, onFocus } = data
  let body: ReactNode
  let actions: ReactNode = null
  switch (block.type) {
    case 'note':
      body = block.data.format === 'markdown' ? <MarkdownNote block={block} /> : <NoteBody block={block} />
      break
    case 'frame': return <FrameView block={block} selected={!!selected} />
    case 'scene':
      body = <SceneBlockBody block={block} />
      actions = <button type="button" className="block-btn nodrag" aria-label="Open full screen" onClick={() => onFocus(block.id)}><Maximize2 size={13} aria-hidden="true" /></button>
      break
    case 'image': body = <img className="block-image" src={String(block.data.src)} alt={String(block.data.title ?? 'Picture')} />; break
    case 'material':
      body = <p className="block-material"><FileText size={16} aria-hidden="true" /> {String(block.data.title ?? 'File')}<span className="muted"> · the tutor can read this</span></p>
      break
    default: body = block.data.card ? <CardBody block={block} /> : <p className="muted">Empty {LABEL[block.type].toLowerCase()}</p>
  }
  return <Shell block={block} selected={!!selected} actions={actions} onFocus={onFocus}>{body}</Shell>
}
