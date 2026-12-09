import '@xyflow/react/dist/style.css'
import { Background, BackgroundVariant, MiniMap, Panel, ReactFlow, useReactFlow, ReactFlowProvider, type Connection, type EdgeChangeset, type Node, type NodeChangeset } from '@xyflow/react'
import { Clapperboard, MessageSquare, Download, Frame, Upload, History, ListTree, Maximize, Sparkles, LayoutGrid, Redo2, StickyNote, Undo2, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { listSavedScenes } from './library'
import { shrink } from '../chat/images'
import { isPicture, useImports } from '../chat/imports'
import { fetchDocuments, type DocumentInfo } from '../chat/socket'
import type { Scene } from '../engine/schema/types.generated'
import { LAB_SCENES } from '../lab/scenes'
import { SceneBody } from '../lab/SceneBody'
import { getBoard, saveBoard } from './api'
import { BlockView, type BlockNode } from './blocks'
import { addBlocks, freeSpot, removeBlocks, useBoard } from './store'
import { newId, SIZE, type Block, type BlockType, type BoardDoc } from './types'
import { EDGE_LABELS, frameAround, nextInDirection, readingOrder, findBlocks, blockTitle } from './navigate'
import { useAutosave } from './useAutosave'
import { useBoardChat } from './useBoardChat'
import { CommandBar } from './CommandBar'
import { SelectionAsk } from '../ui/SelectionAsk'
import { toast } from '../ui/Toast'

const nodeTypes = { block: BlockView }

function toNodes(doc: BoardDoc, prev: Node[], onFocus: (id: string) => void): BlockNode[] {
  const old = new Map(prev.map((n) => [n.id, n]))
  return doc.blocks.map((b) => ({
    id: b.id,
    type: 'block' as const,
    position: { x: b.x, y: b.y },
    width: b.w,
    height: b.h,
    dragHandle: '.block-drag',
    zIndex: b.type === 'frame' ? -1 : 0,
    selected: old.get(b.id)?.selected ?? false,
    data: { block: b, onFocus },
  }))
}

const editingText = (t: EventTarget | null) => {
  const el = t as HTMLElement | null
  return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))
}

function Board({ id }: { id: string }) {
  const { doc, info, error, quiet, undo, redo, load, past, future } = useBoard()
  const flow = useReactFlow()
  const flowRef = useRef(flow)
  useEffect(() => { flowRef.current = flow }, [flow])
  const [nodes, setNodes] = useState<Node[]>([])
  const nodesRef = useRef<Node[]>([])
  const [focus, setFocus] = useState<string | null>(null)
  const [picker, setPicker] = useState<'scene' | 'material' | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const [asking, setAsking] = useState(false)
  const [outline, setOutline] = useState(false)
  const [history, setHistory] = useState(false)
  const [edgeEdit, setEdgeEdit] = useState<string | null>(null)
  const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches
  const [quote, setQuote] = useState<{ text: string; block: string | null } | null>(null)
  useAutosave()
  const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
  const glideTo = useCallback((blockId: string) => {
    window.setTimeout(() => {
      const b = useBoard.getState().doc.blocks.find((x) => x.id === blockId)
      if (b) void flow.setCenter(b.x + b.w / 2, b.y + b.h / 2, { zoom: Math.max(flow.getZoom(), 0.7), duration: reduce ? 0 : 400 })
    }, 40)
  }, [flow, reduce])
  const chat = useBoardChat(glideTo)
  const placeRef = useRef<(type: BlockType, data: Record<string, unknown>) => void>(() => {})
  const conversation = useBoard((st) => st.info?.conversation_id ?? null)
  const imports = useImports(
    useCallback(async () => { if (!conversation) throw new Error('The board is still opening.'); return conversation }, [conversation]),
    useCallback((d: DocumentInfo) => placeRef.current('material', { document_id: d.id, title: d.title }), []),
  )

  useEffect(() => {
    getBoard(id).then((info) => {
      load(info)
      // a board never looked at (made by hand elsewhere, or from a chat) opens showing everything
      const v = info.doc.view
      if (info.doc.blocks.length && v.x === 0 && v.y === 0 && v.zoom === 1) window.setTimeout(() => void flowRef.current.fitView({ padding: '8%' }), 60)
    }).catch((e) => useBoard.getState().setError(String(e.message ?? e)))
  }, [id, load]) // only when the board changes: reloading would throw away unsaved edits

  useEffect(() => {
    const next = toNodes(doc, nodesRef.current, setFocus)
    nodesRef.current = next
    setNodes(next)
  }, [doc])

  const onNodesChange = useCallback((changes: NodeChangeset<Node>) => {
    const next = changes.applyTo(nodesRef.current)
    nodesRef.current = next
    setNodes(next)
    const list = changes.toArray()
    const removed = new Set(list.filter((c) => c.type === 'remove').map((c) => c.id))
    const moved = list.some((c) => c.type === 'position' && c.dragging === false)
    const resized = list.some((c) => c.type === 'dimensions' && c.resizing === false)
    if (!removed.size && !moved && !resized) return
    const { doc: current } = useBoard.getState()
    const byId = new Map(next.map((n) => [n.id, n]))
    let out: BoardDoc = {
      ...current,
      blocks: current.blocks.map((b) => {
        const n = byId.get(b.id)
        if (!n) return b
        return { ...b, x: Math.round(n.position.x), y: Math.round(n.position.y), w: Math.round(n.width ?? n.measured?.width ?? b.w), h: Math.round(n.height ?? n.measured?.height ?? b.h) }
      }),
    }
    if (removed.size) out = removeBlocks(out, removed)
    useBoard.getState().commit(out)
    if (removed.size) toast(`${removed.size === 1 ? 'Block' : `${removed.size} blocks`} deleted`, () => useBoard.getState().undo())
  }, [])

  /** Select one block and bring it to the middle of the screen. */
  const jumpTo = useCallback((blockId: string) => {
    const next = nodesRef.current.map((n) => ({ ...n, selected: n.id === blockId }))
    nodesRef.current = next
    setNodes(next)
    glideTo(blockId)
  }, [glideTo])

  // keys: undo, redo and duplicate; text editors keep their own
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (editingText(e.target)) return
      if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !e.ctrlKey && !e.metaKey)) { e.preventDefault(); setAsking(true); return }
      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.startsWith('Arrow')) {
        const current = nodesRef.current.find((n) => n.selected)?.id ?? null
        const dir = e.key.slice(5).toLowerCase() as 'up' | 'down' | 'left' | 'right'
        const next = nextInDirection(useBoard.getState().doc, current, dir, flow.screenToFlowPosition({ x: innerWidth / 2, y: innerHeight / 2 }))
        if (next) { e.preventDefault(); jumpTo(next) }
        return
      }
      if (e.key === 'Enter' && !e.ctrlKey) {
        const id = nodesRef.current.find((n) => n.selected)?.id
        const b = id && useBoard.getState().doc.blocks.find((x) => x.id === id)
        if (b && b.type === 'scene') { e.preventDefault(); setFocus(b.id) }
        else if (b) {
          const editor = document.querySelector<HTMLElement>(`[data-block="${b.id}"] .ProseMirror, [data-block="${b.id}"] button, [data-block="${b.id}"] input`)
          if (editor) { e.preventDefault(); editor.focus() }
        }
        return
      }
      if (e.shiftKey && e.code === 'Digit1') { e.preventDefault(); void flow.fitView({ padding: '8%', duration: 300 }); return }
      if (!(e.ctrlKey || e.metaKey)) return
      const k = e.key.toLowerCase()
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo() }
      else if ((k === 'z' && e.shiftKey) || k === 'y') { e.preventDefault(); redo() }
      else if (k === 'd') {
        e.preventDefault()
        const chosen = nodesRef.current.filter((n) => n.selected).map((n) => n.id)
        const s = useBoard.getState()
        const copies = s.doc.blocks.filter((b) => chosen.includes(b.id)).map((b) => ({ ...b, id: newId(), x: b.x + 40, y: b.y + 40, by: 'user' as const }))
        if (copies.length) s.commit(addBlocks(s.doc, copies))
      }
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [undo, redo, flow, jumpTo])

  // "Ask about this block" from a block's menu: select it and open the command bar
  useEffect(() => {
    const onAsk = (e: Event) => { jumpTo((e as CustomEvent<string>).detail); setAsking(true) }
    addEventListener('board:ask-about', onAsk)
    return () => removeEventListener('board:ask-about', onAsk)
  }, [jumpTo])

  // Retry on a turn that failed: the failed block makes way for a fresh one in the same place
  useEffect(() => {
    const onRetry = (e: Event) => {
      const { id, question } = (e as CustomEvent<{ id: string; question: string }>).detail
      const s = useBoard.getState()
      const old = s.doc.blocks.find((b) => b.id === id)
      if (!old || s.turn) return
      s.commit(removeBlocks(s.doc, new Set([id])))
      void chat.ask(question, [], { x: old.x, y: old.y })
    }
    addEventListener('board:retry', onRetry)
    return () => removeEventListener('board:retry', onRetry)
  }, [chat])

  const addFrame = () => {
    const s = useBoard.getState()
    const chosen = nodesRef.current.filter((n) => n.selected).map((n) => n.id)
    const frame = frameAround(s.doc, chosen, 'New frame')
    if (frame) { s.commit({ ...s.doc, blocks: [frame, ...s.doc.blocks] }); return }
    place('frame', { title: 'New frame' }, { w: 640, h: 420 })
  }

  const onConnect = useCallback((c: Connection) => {
    if (!c.source || !c.target || c.source === c.target) return
    const s = useBoard.getState()
    if (s.doc.edges.some((e) => e.source === c.source && e.target === c.target)) return
    const id = newId('e')
    s.commit({ ...s.doc, edges: [...s.doc.edges, { id, source: c.source, target: c.target, label: 'related', by: 'user' }] })
    setEdgeEdit(id) // pick what the link means right away
  }, [])

  const onEdgesChange = useCallback((changes: EdgeChangeset) => {
    const removed = new Set(changes.toArray().filter((c) => c.type === 'remove').map((c) => c.id))
    if (!removed.size) return
    const s = useBoard.getState()
    s.commit({ ...s.doc, edges: s.doc.edges.filter((e) => !removed.has(e.id)) })
  }, [])

  /** Put a new block in a free spot near the middle of the screen and select it. */
  const place = (type: BlockType, data: Record<string, unknown>, size = SIZE[type]) => {
    const s = useBoard.getState()
    const centre = flow.screenToFlowPosition({ x: innerWidth / 2, y: innerHeight / 2 })
    const at = freeSpot(s.doc, { x: centre.x - size.w / 2, y: centre.y - size.h / 2 }, size)
    const block: Block = { id: newId(), type, x: at.x, y: at.y, w: size.w, h: size.h, by: 'user', data }
    nodesRef.current = nodesRef.current.map((n) => ({ ...n, selected: false }))
    s.commit(addBlocks(s.doc, [block]))
    window.setTimeout(() => flow.setCenter(block.x + block.w / 2, block.y + block.h / 2, { zoom: Math.max(flow.getZoom(), 0.7), duration: 300 }), 30)
  }
  useEffect(() => { placeRef.current = place })

  // pictures land as picture blocks; every other file is read into this board's chat and lands as a material
  const importFiles = (files: File[]) => {
    for (const f of files.filter(isPicture)) void shrink(f).then((p) => place('image', { src: p.url, title: f.name }))
    const rest = files.filter((f) => !isPicture(f))
    if (rest.length) void imports.add(rest)
  }

  if (!info) return <main className="board-page"><p className="muted board-loading">{error ?? 'Opening the board…'}</p></main>
  const focused = focus ? doc.blocks.find((b) => b.id === focus) : null

  return (
    <main className="board-page" aria-label={`Board: ${info.title}`}
      onDragOver={(e) => e.dataTransfer.types.includes('Files') && e.preventDefault()}
      onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); importFiles([...e.dataTransfer.files]) } }}>
      <h1 className="sr-only">{info.title}</h1>
      <ReactFlow
        nodes={nodes}
        edges={doc.edges.map((e) => ({ id: e.id, source: e.source, target: e.target, label: e.label, className: 'board-edge', labelBgPadding: [6, 3] as [number, number], labelBgBorderRadius: 6 }))}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onEdgeDoubleClick={(_, edge) => setEdgeEdit(edge.id)}
        defaultViewport={doc.view}
        onMoveEnd={(_, v) => quiet({ ...useBoard.getState().doc, view: { x: Math.round(v.x), y: Math.round(v.y), zoom: Number(v.zoom.toFixed(3)) } })}
        minZoom={0.1}
        maxZoom={2}
        deleteKeyCode={['Delete', 'Backspace']}
        panOnDrag
        panOnScroll
        zoomOnScroll={false}
        zoomOnPinch
        selectionKeyCode="Shift"
        zoomActivationKeyCode={['Control', 'Meta']}
        proOptions={{ hideAttribution: false }}
      >
        <Background variant={BackgroundVariant.Dots} gap={22} size={1.2} />
        {!coarse && <MiniMap className="board-minimap" pannable zoomable ariaLabel="Board map: drag to move around" nodeBorderRadius={4} />}
        <Panel position="top-left" className="board-bar">
          <input className="board-title" aria-label="Board title" value={info.title} maxLength={200}
            onChange={(e) => useBoard.setState((s) => ({ info: s.info && { ...s.info, title: e.target.value }, dirty: true }))} />
          <div className="view-switch" role="group" aria-label="View">
            <a href={`#/c/${info.conversation_id}`} aria-pressed="false" role="button"><MessageSquare size={14} aria-hidden="true" /> Chat</a>
            <button type="button" aria-pressed="true"><LayoutGrid size={14} aria-hidden="true" /> Board</button>
          </div>
          <span className="board-status muted" role="status">{error ?? (useBoard.getState().dirty ? 'Saving…' : 'Saved')}</span>
          <button type="button" className="icon-btn" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!past.length || chat.busy} onClick={undo}><Undo2 size={16} aria-hidden="true" /></button>
          <button type="button" className="icon-btn" aria-label="History" aria-pressed={history} title="Restore points" onClick={() => setHistory((v) => !v)}><History size={16} aria-hidden="true" /></button>
          <button type="button" className="icon-btn" aria-label="Export as a web page" title="The whole board as one file that opens offline" onClick={() => void exportBoard(info.id, info.title).catch((e) => useBoard.getState().setError(String(e.message ?? e)))}><Download size={16} aria-hidden="true" /></button>
          <button type="button" className="icon-btn" aria-label="Outline" aria-pressed={outline} title="Outline: every block in reading order" onClick={() => setOutline((v) => !v)}><ListTree size={16} aria-hidden="true" /></button>
          <button type="button" className="icon-btn" aria-label="Show everything" title="Show everything (Shift+1)" onClick={() => void flow.fitView({ padding: '8%', duration: 300 })}><Maximize size={16} aria-hidden="true" /></button>
          <button type="button" className="icon-btn" aria-label="Redo" title="Redo (Ctrl+Shift+Z)" disabled={!future.length} onClick={redo}><Redo2 size={16} aria-hidden="true" /></button>
        </Panel>
        <Panel position="bottom-center" className="board-add" aria-label="Add to the board">
          <button type="button" className="chip-btn ask" onClick={() => setAsking(true)} title="Ask the tutor (/ or Ctrl+K)"><Sparkles size={14} aria-hidden="true" /> Ask</button>
          <button type="button" className="chip-btn" onClick={() => place('note', { text: '' })}><StickyNote size={14} aria-hidden="true" /> Note</button>
          <button type="button" className="chip-btn" onClick={() => fileInput.current?.click()} title="Pictures, documents, slides, spreadsheets, audio, video (or drop them on the board)"><Upload size={14} aria-hidden="true" /> Import</button>
          <button type="button" className="chip-btn" onClick={() => setPicker('scene')}><Clapperboard size={14} aria-hidden="true" /> Scene</button>
          <button type="button" className="chip-btn" onClick={addFrame} title="Frame around the selected blocks"><Frame size={14} aria-hidden="true" /> Frame</button>
          <input ref={fileInput} type="file" hidden multiple aria-label="Import files"
            onChange={(e) => {
              const files = [...(e.target.files ?? [])]
              e.target.value = ''
              importFiles(files)
            }} />
        </Panel>
        {imports.items.length > 0 && (
          <Panel position="bottom-left" className="board-imports">
            <ul className="imports" aria-label="Files">
              {imports.items.map((i) => (
                <li key={i.key} className={`import ${i.state}`}>
                  <span className="import-name">{i.name}</span>
                  <span className="import-state" role={i.state === 'failed' ? 'alert' : 'status'}>{i.state === 'uploading' ? 'Uploading…' : i.state === 'reading' ? 'Reading…' : i.state === 'ready' ? 'Added' : `Could not read it. ${i.detail ?? ''}`}</span>
                  {(i.state === 'ready' || i.state === 'failed') && <button type="button" className="icon-btn" aria-label={`Dismiss ${i.name}`} onClick={() => imports.dismiss(i.key)}><X size={12} aria-hidden="true" /></button>}
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </ReactFlow>

      {asking && (
        <CommandBar
          busy={chat.busy}
          selected={nodes.filter((n) => n.selected).length}
          onClose={() => { setAsking(false); setQuote(null) }}
          quote={quote?.text ?? null}
          onCommand={(cmd, arg) => {
            if (cmd === 'note') place('note', { text: arg })
            else if (cmd === 'frame') addFrame()
            else if (cmd === 'visual' || cmd === 'scene') setPicker('scene')
            else if (cmd === 'material') setPicker('material')
            else if (cmd === 'picture') fileInput.current?.click()
            setAsking(false)
          }}
          findBlocks={(text) => findBlocks(useBoard.getState().doc, text)}
          onJump={(id) => { setAsking(false); jumpTo(id) }}
          onDropQuote={() => setQuote(null)}
          onAsk={async (q) => {
            const chosen = nodesRef.current.filter((n) => n.selected).map((n) => n.id)
            if (quote?.block && !chosen.includes(quote.block)) chosen.push(quote.block) // the quoted block is what it is about
            const centre = flow.screenToFlowPosition({ x: innerWidth / 2, y: innerHeight / 2 })
            const ok = await chat.ask(q, chosen, centre)
            if (ok) { setAsking(false); setQuote(null) }
            return ok
          }}
        />
      )}
      {history && <HistoryPanel boardId={info.id} onClose={() => setHistory(false)} />}
      {outline && (
        <nav className="board-outline" aria-label="Outline">
          <header><h2>Outline</h2><button type="button" className="icon-btn" aria-label="Close outline" onClick={() => setOutline(false)}><X size={16} aria-hidden="true" /></button></header>
          <ol>
            {readingOrder(doc).map(({ block, depth }) => (
              <li key={block.id} style={{ paddingLeft: depth * 14 }}>
                <button type="button" onClick={() => jumpTo(block.id)}>
                  <span className="outline-kind">{block.type === 'note' && block.data.role === 'answer' ? 'Answer' : block.type}</span> {blockTitle(block)}
                </button>
              </li>
            ))}
            {doc.blocks.length === 0 && <li className="muted">The board is empty.</li>}
          </ol>
        </nav>
      )}
      {edgeEdit && (() => {
        const edge = doc.edges.find((e) => e.id === edgeEdit)
        if (!edge) return null
        return (
          <div className="board-picker edge-editor" role="dialog" aria-label="What this connector means">
            <header><h2>What this connector means</h2><button type="button" className="icon-btn" aria-label="Close" onClick={() => setEdgeEdit(null)}><X size={16} aria-hidden="true" /></button></header>
            <ul>
              {EDGE_LABELS.map((l) => (
                <li key={l}><button type="button" aria-pressed={edge.label === l} onClick={() => { const s = useBoard.getState(); s.commit({ ...s.doc, edges: s.doc.edges.map((e) => (e.id === edge.id ? { ...e, label: l } : e)) }); setEdgeEdit(null) }}>{l}</button></li>
              ))}
              <li><button type="button" className="danger" onClick={() => { const s = useBoard.getState(); s.commit({ ...s.doc, edges: s.doc.edges.filter((e) => e.id !== edge.id) }); setEdgeEdit(null) }}>Remove connector</button></li>
            </ul>
          </div>
        )
      })()}
      <SelectionAsk onAsk={(text, host) => { setQuote({ text, block: host.dataset.block ?? null }); setAsking(true) }} />
      {chat.busy && <p className="board-turn-status" role="status">{chat.status ?? 'The tutor is answering…'}</p>}
      {picker === 'scene' && <ScenePicker onClose={() => setPicker(null)} onPick={(scene) => { setPicker(null); place('scene', { scene }) }} />}
      {picker === 'material' && <MaterialPicker onClose={() => setPicker(null)} onPick={(d) => { setPicker(null); place('material', { document_id: d.id, title: d.title }) }} />}
      {focused && focused.type === 'scene' && (
        <div className="board-focus" role="dialog" aria-label="Scene, full screen" onKeyDown={(e) => e.key === 'Escape' && setFocus(null)}>
          <button type="button" className="icon-btn board-focus-close" aria-label="Close full screen" autoFocus onClick={() => setFocus(null)}><X size={18} aria-hidden="true" /></button>
          <SceneBody scene={focused.data.scene as Scene} resumeKey={`board:${focused.id}`} />
        </div>
      )}
    </main>
  )
}

async function exportBoard(id: string, title: string) {
  const { info, doc, saved } = useBoard.getState()
  if (info) { const r = await saveBoard(info.id, info.version, doc, info.title); saved(r.version, doc, r.title) } // export what is on screen
  const r = await fetch(`/api/boards/${id}/export`, { method: 'POST' })
  if (!r.ok) throw new Error((await r.json().catch(() => null))?.detail ?? 'export failed')
  const url = URL.createObjectURL(await r.blob())
  Object.assign(document.createElement('a'), { href: url, download: `${title.replace(/[^\w -]/g, '').trim().replace(/\s+/g, '-') || 'board'}.html` }).click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

type Point = { id: string; reason: string; created_at: string; blocks: number }
const REASON: Record<string, string> = { tutor: 'Before the tutor changed blocks', timer: 'Automatic', manual: 'Saved by you', migration: 'Made from the chat' }

/** Restore points: save one now, or go back to one (that step can itself be undone). */
function HistoryPanel({ boardId, onClose }: { boardId: string; onClose: () => void }) {
  const [points, setPoints] = useState<Point[] | null>(null)
  const load = useCallback(() => { fetch(`/api/boards/${boardId}/snapshots`).then((r) => r.json()).then(setPoints).catch(() => setPoints([])) }, [boardId])
  useEffect(load, [load])
  const savePoint = () => {
    const { doc } = useBoard.getState()
    void fetch(`/api/boards/${boardId}/snapshots`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason: 'manual', doc }) }).then(load)
  }
  const restore = async (p: Point) => {
    if (!confirm(`Go back to the board as it was at ${new Date(p.created_at.endsWith('Z') ? p.created_at : `${p.created_at}Z`).toLocaleString()}? You can undo this.`)) return
    const snap = await fetch(`/api/boards/${boardId}/snapshots/${p.id}`).then((r) => r.json())
    const s = useBoard.getState()
    s.commit({ ...snap.doc, view: s.doc.view })
    onClose()
  }
  return (
    <div className="board-picker board-history" role="dialog" aria-label="Restore points">
      <header><h2>Restore points</h2><button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><X size={16} aria-hidden="true" /></button></header>
      <button type="button" className="btn primary" onClick={savePoint}>Save a restore point now</button>
      <ul>
        {points?.map((p) => (
          <li key={p.id}>
            <span>{REASON[p.reason] ?? p.reason}<br /><span className="muted">{new Date(p.created_at.endsWith('Z') ? p.created_at : `${p.created_at}Z`).toLocaleString()} · {p.blocks} blocks</span></span>
            <button type="button" className="chip-btn" onClick={() => void restore(p)}>Restore</button>
          </li>
        ))}
        {points?.length === 0 && <li className="muted">No restore points yet. One is made before the tutor changes your blocks and every ten minutes of work.</li>}
      </ul>
    </div>
  )
}

function Picker({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [onClose])
  return (
    <div className="board-picker" role="dialog" aria-label={title}>
      <header><h2>{title}</h2><button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><X size={16} aria-hidden="true" /></button></header>
      {children}
    </div>
  )
}

function ScenePicker({ onPick, onClose }: { onPick: (s: Scene) => void; onClose: () => void }) {
  const [saved, setSaved] = useState<{ id: string; title: string }[]>([])
  useEffect(() => { listSavedScenes().then(setSaved).catch(() => {}) }, [])
  const lab = useMemo(() => Object.values(LAB_SCENES), [])
  return (
    <Picker title="Add a visual" onClose={onClose}>
      {saved.length > 0 && <h3>Your visuals</h3>}
      <ul>
        {saved.map((s) => <li key={s.id}><button type="button" onClick={() => void fetch(`/api/scenes/${s.id}`).then((r) => r.json()).then((d) => onPick(d.scene))}>{s.title}</button></li>)}
      </ul>
      <h3>Built-in visuals</h3>
      <ul>{lab.map((s) => <li key={s.href}><button type="button" onClick={() => onPick(s.scene as unknown as Scene)}>{s.label}</button></li>)}</ul>
    </Picker>
  )
}

function MaterialPicker({ onPick, onClose }: { onPick: (d: DocumentInfo) => void; onClose: () => void }) {
  const [docs, setDocs] = useState<DocumentInfo[] | null>(null)
  useEffect(() => { fetchDocuments().then(setDocs).catch(() => setDocs([])) }, [])
  return (
    <Picker title="Add a material from the library" onClose={onClose}>
      {docs?.length === 0 && <p className="muted">The library is empty. Upload files from the Materials library page.</p>}
      <ul>{docs?.map((d) => <li key={d.id}><button type="button" onClick={() => onPick(d)}>{d.title}</button></li>)}</ul>
    </Picker>
  )
}

export function BoardPage({ id }: { id: string }) {
  return (
    <ReactFlowProvider>
      <Board key={id} id={id} />
    </ReactFlowProvider>
  )
}
