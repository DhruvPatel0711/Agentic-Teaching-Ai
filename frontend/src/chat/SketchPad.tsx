import { ArrowUpRight, Circle, Eraser, PenLine, Undo2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Segmented } from '../ui/Segmented'
import type { Attached } from './images'

type Tool = 'pen' | 'arrow' | 'circle'
type Pt = [number, number]
export type Stroke = { tool: Tool; color: string; points: Pt[] }

const WORDS: Record<Tool, [string, string]> = { pen: ['line', 'lines'], arrow: ['arrow', 'arrows'], circle: ['circle', 'circles'] }

/** "2 circles and 1 arrow": said with the picture, so a model that misses the marks still knows they are there. */
export function describeMarks(strokes: Stroke[]): string {
  const n = (t: Tool) => strokes.filter((s) => s.tool === t).length
  const parts = (['circle', 'arrow', 'pen'] as Tool[]).filter((t) => n(t)).map((t) => `${n(t)} ${WORDS[t][n(t) === 1 ? 0 : 1]}`)
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0] ?? ''
}

export function drawStroke(ctx: CanvasRenderingContext2D, s: Stroke, width: number) {
  const p = s.points
  if (p.length < 2) return
  ctx.strokeStyle = s.color
  ctx.lineWidth = width
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  if (s.tool === 'pen') {
    ctx.moveTo(...p[0])
    for (const q of p.slice(1)) ctx.lineTo(...q)
  } else if (s.tool === 'circle') {
    const [a, b] = [p[0], p.at(-1)!]
    ctx.ellipse((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.abs(b[0] - a[0]) / 2 || 1, Math.abs(b[1] - a[1]) / 2 || 1, 0, 0, Math.PI * 2)
  } else {
    const [a, b] = [p[0], p.at(-1)!]
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), head = width * 4
    ctx.moveTo(...a)
    ctx.lineTo(...b)
    ctx.moveTo(b[0] - head * Math.cos(ang - 0.5), b[1] - head * Math.sin(ang - 0.5))
    ctx.lineTo(...b)
    ctx.lineTo(b[0] - head * Math.cos(ang + 0.5), b[1] - head * Math.sin(ang + 0.5))
  }
  ctx.stroke()
}

/** Draw on a blank page, a picture you attached or a still of a visual; Attach gives the drawing to the message. */
export function SketchPad({ background, onDone, onCancel }: { background?: string; onDone: (a: Attached, marks: string) => void; onCancel: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [size, setSize] = useState<[number, number]>([1000, 640])
  const [tool, setTool] = useState<Tool>('circle')
  const css = getComputedStyle(document.documentElement)
  const colors = [css.getPropertyValue('--pal-2').trim() || '#1d4ed8', css.getPropertyValue('--pal-1').trim() || '#c2410c', '#111111']
  const [color, setColor] = useState(colors[0])
  const [strokes, setStrokes] = useState<Stroke[]>([])
  const live = useRef<Stroke | null>(null)
  const width = Math.max(3, Math.round(size[0] / 220))

  useEffect(() => {
    if (!background) return
    const i = new Image()
    i.onload = () => {
      const k = Math.min(1, 1280 / Math.max(i.naturalWidth, i.naturalHeight))
      setSize([Math.round(i.naturalWidth * k), Math.round(i.naturalHeight * k)])
      setImg(i)
    }
    i.src = background
  }, [background])

  const paint = () => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, size[0], size[1])
    if (img) ctx.drawImage(img, 0, 0, size[0], size[1])
    for (const s of live.current ? [...strokes, live.current] : strokes) drawStroke(ctx, s, width)
  }
  useEffect(paint)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel()
      if ((e.ctrlKey || e.metaKey) && e.key === 'z') setStrokes((s) => s.slice(0, -1))
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [onCancel])

  const at = (e: React.PointerEvent): Pt => {
    const r = canvas.current!.getBoundingClientRect()
    return [((e.clientX - r.left) / r.width) * size[0], ((e.clientY - r.top) / r.height) * size[1]]
  }
  const done = () => {
    const url = canvas.current!.toDataURL('image/jpeg', 0.9)
    onDone({ mime: 'image/jpeg', data: url.split(',')[1], url }, describeMarks(strokes))
  }

  return createPortal(
    <div className="visual-focus sketch" role="dialog" aria-modal="true" aria-label="Sketch">
      <div className="sketch-box">
        <div className="sketch-tools">
          <Segmented label="Tool" value={tool} onChange={setTool}
            options={[{ id: 'circle', label: 'Circle', icon: Circle }, { id: 'arrow', label: 'Arrow', icon: ArrowUpRight }, { id: 'pen', label: 'Pen', icon: PenLine }]} />
          <div className="sketch-colors" role="radiogroup" aria-label="Colour">
            {colors.map((c, i) => (
              <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={['Second colour', 'First colour', 'Black'][i]} style={{ background: c }} onClick={() => setColor(c)} />
            ))}
          </div>
          <button type="button" className="icon-btn" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!strokes.length} onClick={() => setStrokes((s) => s.slice(0, -1))}><Undo2 size={16} aria-hidden="true" /></button>
          <button type="button" className="icon-btn" aria-label="Clear" title="Clear the marks" disabled={!strokes.length} onClick={() => setStrokes([])}><Eraser size={16} aria-hidden="true" /></button>
          <span className="composer-gap" />
          <button type="button" className="icon-btn" aria-label="Close without attaching" onClick={onCancel}><X size={16} aria-hidden="true" /></button>
        </div>
        <canvas ref={canvas} width={size[0]} height={size[1]} className="sketch-canvas" aria-label={background ? 'The picture: draw on it' : 'A blank page: draw on it'}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); live.current = { tool, color, points: [at(e)] }; paint() }}
          onPointerMove={(e) => { if (!live.current) return; const p = at(e); live.current.points = tool === 'pen' ? [...live.current.points, p] : [live.current.points[0], p]; paint() }}
          onPointerUp={() => { const s = live.current; live.current = null; if (s && s.points.length > 1) setStrokes((all) => [...all, s]) }} />
        <div className="sketch-foot">
          <span className="hint">{strokes.length ? `Marked: ${describeMarks(strokes)}` : 'Circle or point at what you mean, then attach it to your question.'}</span>
          <button type="button" className="btn" onClick={onCancel}>Cancel</button>
          <button type="button" className="btn primary" disabled={!background && !strokes.length} onClick={done}>Attach</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
