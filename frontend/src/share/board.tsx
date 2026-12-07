// The read-only board page: one HTML file with the board and a small viewer. Pan, zoom, play the
// scenes and answer the quizzes; nothing is saved and nothing is fetched.
import '@xyflow/react/dist/style.css'
import '@fontsource-variable/instrument-sans'
import '@fontsource-variable/newsreader'
import '../index.css'
import { Background, BackgroundVariant, ReactFlow, type NodeProps, type Node } from '@xyflow/react'
import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Cards } from '../chat/Cards'
import { Markdown } from '../chat/Markdown'
import type { Card } from '../chat/socket'
import type { Scene } from '../engine/schema/types.generated'
import { validateScene } from '../engine/validate/validate'
import { SceneBody } from '../lab/SceneBody'
import type { Block, BoardDoc } from '../boards/types'

type ViewNode = Node<{ block: Block }, 'view'>

function BlockBody({ block }: { block: Block }) {
  const [card, setCard] = useState(block.data.card as Card | undefined)
  const d = block.data
  switch (block.type) {
    case 'note': return <div className="note-markdown"><Markdown text={String(d.text ?? '')} /></div>
    case 'scene': {
      const scene = d.scene as Scene
      return validateScene(scene).ok ? <div className="block-scene"><SceneBody scene={scene} /></div> : <p className="muted">This scene could not be checked, so it is not shown.</p>
    }
    case 'image': return <img className="block-image" src={String(d.src ?? '')} alt={String(d.title ?? 'Picture')} />
    case 'material': return <p className="block-material">{String(d.title ?? 'File')}</p>
    default: return card ? <Cards cards={[card]} conversationId={null} busy={false} onAsk={() => {}} onChange={(c) => setCard(c)} /> : null
  }
}

function ViewBlock({ data }: NodeProps<ViewNode>) {
  const b = data.block
  if (b.type === 'frame') return <div className="board-frame" role="group" aria-label={`Frame: ${String(b.data.title ?? '')}`}><header className="frame-title">{String(b.data.title ?? '')}</header></div>
  return (
    <div className={`board-block kind-${b.type}`} role="group" aria-label={b.type}>
      <div className="block-body nodrag nowheel"><BlockBody block={b} /></div>
    </div>
  )
}

function Viewer() {
  const raw = JSON.parse(document.getElementById('board-data')?.textContent ?? '{}') as { title?: string; doc?: BoardDoc }
  const doc = raw.doc
  if (!doc || !Array.isArray(doc.blocks)) return <main className="shared"><p role="alert">This file does not contain a board.</p></main>
  const nodes: ViewNode[] = doc.blocks.map((b) => ({ id: b.id, type: 'view', position: { x: b.x, y: b.y }, width: b.w, height: b.h, zIndex: b.type === 'frame' ? -1 : 0, draggable: false, data: { block: b } }))
  const edges = doc.edges.map((e) => ({ id: e.id, source: e.source, target: e.target, label: e.label, className: 'board-edge' }))
  return (
    <main className="board-page" aria-label={`Board: ${raw.title ?? ''}`}>
      <ReactFlow nodes={nodes} edges={edges} nodeTypes={{ view: ViewBlock }} fitView nodesDraggable={false} nodesConnectable={false} elementsSelectable={false} minZoom={0.1} maxZoom={2} proOptions={{ hideAttribution: false }}>
        <Background variant={BackgroundVariant.Dots} gap={22} size={1.2} />
      </ReactFlow>
      <p className="board-export-foot">{raw.title} · made with the Tutor · drag to move around, scroll to zoom</p>
    </main>
  )
}

createRoot(document.getElementById('root')!).render(<StrictMode><Viewer /></StrictMode>)
