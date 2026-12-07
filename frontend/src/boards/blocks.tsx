import { Handle, NodeResizer, Position, useViewportStore, type Node, type NodeProps } from '@xyflow/react'
import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { FileText, GripHorizontal, Image as ImageIcon, Maximize2, StickyNote, Trash2, Clapperboard, HelpCircle, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Cards } from '../chat/Cards'
import { Markdown } from '../chat/Markdown'
import type { Card } from '../chat/socket'
import type { Scene } from '../engine/schema/types.generated'
import { SceneBody } from '../lab/SceneBody'
import { stageStill } from '../lab/shareScene'
import { patchData, removeBlocks, useBoard } from './store'
import type { Block, BlockType } from './types'

export type BlockNode = Node<{ block: Block; onFocus: (id: string) => void }, 'block'>

const LIVE_ZOOM = 0.55 // below this a stage scene is too small to use: a still picture stands in
const stills = new Map<string, string>()

const ICON: Partial<Record<BlockType, LucideIcon>> = { note: StickyNote, scene: Clapperboard, image: ImageIcon, material: FileText, quiz: HelpCircle }
const LABEL: Record<BlockType, string> = {
  note: 'Note', scene: 'Scene', quiz: 'Quiz', practice: 'Practice', choices: 'Choice', math: 'Maths', document: 'Document',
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
  if (block.type === 'note') return String(d.text ?? '').replace(/[#*_`>]/g, '').trim().split('\n')[0].slice(0, 60) || (d.role === 'answer' ? 'Answer' : 'Note')
  return LABEL[block.type]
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
function Shell({ block, selected, children, actions }: { block: Block; selected: boolean; children: ReactNode; actions?: ReactNode }) {
  const Icon = ICON[block.type] ?? StickyNote
  return (
    <div className={`board-block kind-${block.type}${selected ? ' is-selected' : ''}`} role="group" aria-label={`${LABEL[block.type]}: ${title(block)}`}>
      <NodeResizer isVisible={selected} minWidth={160} minHeight={80} lineClassName="board-resize-line" handleClassName="board-resize-handle" />
      <Ends />
      <header className="block-drag" title="Drag to move">
        <GripHorizontal size={14} aria-hidden="true" className="grip" />
        <Icon size={14} aria-hidden="true" />
        <span className="block-title">{title(block)}</span>
        {actions}
        <button type="button" className="block-btn nodrag" aria-label={`Delete ${LABEL[block.type].toLowerCase()}`} onClick={() => { const s = useBoard.getState(); s.commit(removeBlocks(s.doc, new Set([block.id]))) }}>
          <Trash2 size={13} aria-hidden="true" />
        </button>
      </header>
      <div className="block-body nodrag nowheel" data-askable data-block={block.id}>{children}</div>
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
  return (
    <div className="note-markdown" onDoubleClick={() => block.status !== 'streaming' && setEditing(true)}>
      {text ? <Markdown text={text} /> : <p className="muted">{block.status === 'streaming' ? 'Thinking…' : 'Empty note'}</p>}
      {block.status === 'streaming' && text && <span className="note-cursor" aria-hidden="true" />}
      {saw && block.status !== 'streaming' && <p className="note-saw muted">Tutor saw the board outline and {saw.length} block{saw.length === 1 ? '' : 's'} in full</p>}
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
  useEffect(() => {
    if (!live || stills.has(block.id)) return
    const t = window.setTimeout(() => {
      if (body.current?.querySelector('svg.scene')) stageStill(body.current, 0.6).then((url) => { stills.set(block.id, url); setStill(url) }).catch(() => {})
    }, 900)
    return () => window.clearTimeout(t)
  }, [block.id, live])
  const scene = block.data.scene as Scene
  return live ? <div ref={body} className="block-scene"><SceneBody scene={scene} resumeKey={`board:${block.id}`} /></div> : <img className="block-still" src={still!} alt={`${scene.metadata.title} (zoom in to play)`} />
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
  return <Shell block={block} selected={!!selected} actions={actions}>{body}</Shell>
}
