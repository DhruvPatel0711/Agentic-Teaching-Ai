// M0 spike: is React Flow smooth with ten live scenes, a rich-text note and pan/zoom on this PC?
// Two modes to compare: "all live" (every scene mounted and running) and "smart" (only scenes in
// view are mounted, and below a zoom level a still picture replaces the live player).
import '@xyflow/react/dist/style.css'
import { Background, BackgroundVariant, ReactFlow, useViewportStore, type Node, type NodeProps, type ReactFlowInstance } from '@xyflow/react'
import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Scene } from '../../engine/schema/types.generated'
import { LAB_SCENES } from '../../lab/scenes'
import { SceneBody } from '../../lab/SceneBody'
import { stageStill } from '../../lab/shareScene'

const LIVE_ZOOM = 0.55 // below this a scene is too small to use, so a picture stands in
const stills = new Map<string, string>()

type SceneData = { scene: Scene; title: string; mode: 'live' | 'smart' }
type NoteData = { text: string }

function SceneNode({ id, data }: NodeProps<Node<SceneData>>) {
  const near = useViewportStore((s) => s.transform[2] >= LIVE_ZOOM) // re-renders only when crossing the threshold
  const body = useRef<HTMLDivElement>(null)
  const [still, setStill] = useState(stills.get(id) ?? null)
  const live = data.mode === 'live' || near || !still
  useEffect(() => {
    if (!live || stills.has(id)) return
    const t = window.setTimeout(() => {
      if (!body.current) return
      stageStill(body.current, 0.6).then((url) => { stills.set(id, url); setStill(url) }).catch(() => {})
    }, 900)
    return () => window.clearTimeout(t)
  }, [id, live])
  return (
    <div className="spike-block" style={{ width: 640, height: 540 }}>
      <header className="spike-drag">{data.title}</header>
      {live ? (
        <div ref={body} className="spike-scene nodrag nowheel"><SceneBody scene={data.scene} /></div>
      ) : (
        <img className="spike-still" src={still!} alt={`${data.title} (paused)`} />
      )}
    </div>
  )
}

function NoteNode({ data }: NodeProps<Node<NoteData>>) {
  const editor = useEditor({ extensions: [StarterKit], content: data.text })
  return (
    <div className="spike-block spike-note" style={{ width: 420 }}>
      <header className="spike-drag">Note</header>
      <EditorContent editor={editor} className="nodrag nowheel spike-editor" />
    </div>
  )
}

const nodeTypes = { scene: SceneNode, note: NoteNode }

export function Spike() {
  const [mode, setMode] = useState<'live' | 'smart'>(() => (location.hash.includes('mode=live') ? 'live' : 'smart'))
  const nodes = useMemo<Node[]>(() => {
    const scenes = Object.values(LAB_SCENES).slice(0, 10)
    const out: Node[] = scenes.map((s, i) => ({
      id: `s${i}`, type: 'scene', position: { x: (i % 4) * 700, y: Math.floor(i / 4) * 620 }, dragHandle: '.spike-drag',
      data: { scene: s.scene as unknown as Scene, title: s.label, mode },
    }))
    out.push({ id: 'n1', type: 'note', position: { x: -480, y: 0 }, dragHandle: '.spike-drag', data: { text: '<h2>Spike note</h2><p>Type here. <strong>Bold</strong>, lists and headings work.</p><ul><li>one</li><li>two</li></ul>' } })
    return out
  }, [mode])
  const onInit = (flow: ReactFlowInstance) => { (window as unknown as { __flow: ReactFlowInstance }).__flow = flow }
  return (
    <main className="spike" aria-label="Board spike">
      <div className="spike-bar">
        <a href="#/" className="back">← Back</a>
        <span>M0 spike · {mode === 'live' ? 'all scenes live' : 'only visible scenes live, pictures when zoomed out'}</span>
        <button type="button" className="chip-btn" onClick={() => setMode(mode === 'live' ? 'smart' : 'live')}>Switch to {mode === 'live' ? 'smart' : 'all live'}</button>
      </div>
      <ReactFlow
        key={mode}
        defaultNodes={nodes}
        nodeTypes={nodeTypes}
        onInit={onInit}
        onlyRenderVisibleElements={mode === 'smart'}
        minZoom={0.1}
        maxZoom={2}
        fitView
        proOptions={{ hideAttribution: false }}
      >
        <Background variant={BackgroundVariant.Dots} gap={22} size={1.2} />
      </ReactFlow>
    </main>
  )
}
