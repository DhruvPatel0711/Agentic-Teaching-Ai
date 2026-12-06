import { useEffect, useMemo, useState } from 'react'
import { CATEGORY_SYMBOL, formatValue, rate } from '../engine/format/format'
import { elementPositions } from '../engine/layout/layout'
import { project, type Point, type View } from '../engine/projection/projection'
import type { Scene, Threshold } from '../engine/schema/types.generated'
import type { VariableStore } from '../engine/variables/store'
import { useNumber, usePrefersReducedMotion, useStoreVersion, useVariable } from './hooks'

type El = Scene['elements'][number]

const PACKET_MS = 650
const MAX_PACKETS = 60
const MAX_STAGGER = 6 // a burst of hundreds must not queue up for minutes (found by benchmark D)
const MAX_SLOTS = 20
const MAX_FIGURES = 12

interface Packet {
  key: number
  connectorId: string
  born: number
}

export type Highlight = { ids: ReadonlySet<string>; effect: 'outline' | 'spotlight' } | null

/** Where packets come from: the simulation (on its events) or a lesson step. */
export interface PacketSource {
  subscribe(send: (connectorIds: string[]) => void): () => void
}

interface Props {
  scene: Scene
  store: VariableStore
  packets: PacketSource
  /** Ids on screen right now; null shows everything (a scene without a lesson). */
  visible?: ReadonlySet<string> | null
  highlight?: Highlight
  /** Selecting an element (click, or Enter / Space when focused) tells the page which one. */
  selected?: string | null
  onSelect?: (id: string | null) => void
}

export function SceneView({ scene, store, packets: source, visible = null, highlight = null, selected = null, onSelect }: Props) {
  const shown = (id: string) => visible === null || visible.has(id)
  const projection = scene.stage?.projection ?? 'isometric'
  const view: View = useMemo(
    () => ({ projection, scale: projection === 'flat' ? 64 : 34, heightScale: 30 }),
    [projection],
  )

  // Where each element is on screen. Elements without a position are spread along a row.
  const at = useMemo(() => {
    const map = new Map<string, { world: { x: number; y: number }; screen: Point }>()
    const positions = elementPositions(scene)
    scene.elements.forEach((e, i) => {
      const world = positions.get(e.id) ?? { x: i * 4, y: 2 }
      map.set(e.id, { world, screen: project(world, view) })
    })
    return map
  }, [scene, view])

  const frame = useMemo(() => {
    const pts = [...at.values()].map((p) => p.screen)
    const pad = 90
    const minX = Math.min(...pts.map((p) => p.x)) - pad
    const maxX = Math.max(...pts.map((p) => p.x)) + pad
    const minY = Math.min(...pts.map((p) => p.y)) - pad - 20
    const maxY = Math.max(...pts.map((p) => p.y)) + pad
    return { minX, minY, w: maxX - minX, h: maxY - minY }
  }, [at])

  // ---- packets: a dot travels along a connector when the matching event happens ------------
  const reduced = usePrefersReducedMotion()
  const [packets, setPackets] = useState<Packet[]>([])
  const [now, setNow] = useState(0)
  useEffect(() => {
    if (reduced) return
    let key = 0
    return source.subscribe((connectorIds) => {
      const start = performance.now()
      // several packets on one connector leave one after another, not on top of each other
      const seen = new Map<string, number>()
      const fresh = connectorIds.map((connectorId) => {
        const n = seen.get(connectorId) ?? 0
        seen.set(connectorId, n + 1)
        return { key: key++, connectorId, born: start + Math.min(n, MAX_STAGGER) * 220 }
      })
      if (fresh.length > 0) setPackets((old) => [...old, ...fresh].slice(0, MAX_PACKETS))
    })
  }, [source, reduced])
  const moving = packets.length > 0
  useEffect(() => {
    if (!moving) return
    let frame = 0
    const loop = () => {
      const t = performance.now()
      setNow(t)
      setPackets((old) => {
        const alive = old.filter((p) => t - p.born < PACKET_MS)
        return alive.length === old.length ? old : alive
      })
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [moving])

  const ordered = [...scene.elements].sort(
    (a, b) => (at.get(a.id)?.screen.y ?? 0) - (at.get(b.id)?.screen.y ?? 0),
  )

  return (
    <svg
      className={`scene${highlight?.effect === 'spotlight' && highlight.ids.size > 0 ? ' spot' : ''}`}
      viewBox={`${frame.minX} ${frame.minY} ${frame.w} ${frame.h}`}
      role="group"
      aria-labelledby="scene-title scene-desc"
    >
      <title id="scene-title">{scene.metadata.title}</title>
      <SceneDescription scene={scene} store={store} visible={visible} />
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
          <path d="M0,0 L10,5 L0,10 z" className="arrow-head" />
        </marker>
      </defs>

      {scene.stage?.grid !== false && <Grid at={at} view={view} />}

      {(scene.relations ?? []).filter((r) => shown(r.id)).map((r) => {
        const a = at.get(r.source)?.screen
        const b = at.get(r.target)?.screen
        if (!a || !b) return null
        const [p, q] = shorten(a, b, 34)
        return (
          <g key={r.id}>
            <line className="connector" x1={p.x} y1={p.y} x2={q.x} y2={q.y} markerEnd="url(#arrow)" />
            {r.label && <text className="connector-label" x={(p.x + q.x) / 2} y={(p.y + q.y) / 2 - 8}>{r.label}</text>}
          </g>
        )
      })}

      {ordered.filter((e) => shown(e.id)).map((e) => {
        const place = at.get(e.id)!
        const lit = highlight?.ids.has(e.id) ?? false
        return (
          <g
            key={e.id}
            className={`item${lit ? ' hl' : ''}${selected === e.id ? ' selected' : ''}`}
            role={onSelect ? 'button' : undefined}
            tabIndex={onSelect ? 0 : undefined}
            aria-label={onSelect ? `${e.label}. Select to learn about it.` : undefined}
            aria-pressed={onSelect ? selected === e.id : undefined}
            onClick={onSelect ? () => onSelect(selected === e.id ? null : e.id) : undefined}
            onKeyDown={
              onSelect
                ? (ev) => {
                    if (ev.key === 'Enter' || ev.key === ' ') {
                      ev.preventDefault()
                      onSelect(selected === e.id ? null : e.id)
                    }
                  }
                : undefined
            }
            transform={`translate(${place.screen.x} ${place.screen.y})`}>
            {lit && <ellipse className="halo" cx={0} cy={6} rx={58} ry={31} />}
            {onSelect && <ellipse className="halo-sel" cx={0} cy={6} rx={62} ry={34} />}
            <Shape el={e} view={view} world={place.world} store={store} />
            <Decorations el={e} scene={scene} store={store} visible={visible} />
          </g>
        )
      })}

      {packets.map((pk) => {
        const r = scene.relations?.find((x) => x.id === pk.connectorId)
        const a = r && at.get(r.source)?.screen
        const b = r && at.get(r.target)?.screen
        if (!a || !b || !shown(pk.connectorId)) return null
        if (now < pk.born) return null // waiting its turn
        const [p, q] = shorten(a, b, 34)
        const t = Math.min(1, (now - pk.born) / PACKET_MS)
        return <circle key={pk.key} className="packet" r={5} cx={p.x + (q.x - p.x) * t} cy={p.y + (q.y - p.y) * t} />
      })}
    </svg>
  )
}

/** Shorten a line by `gap` at both ends so it does not run into the shapes. */
function shorten(a: Point, b: Point, gap: number): [Point, Point] {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len = Math.hypot(dx, dy) || 1
  const ux = (dx / len) * gap
  const uy = (dy / len) * gap
  return [{ x: a.x + ux, y: a.y + uy }, { x: b.x - ux, y: b.y - uy }]
}

function Grid({ at, view }: { at: Map<string, { world: { x: number; y: number } }>; view: View }) {
  const worlds = [...at.values()].map((p) => p.world)
  const x0 = Math.floor(Math.min(...worlds.map((w) => w.x))) - 2
  const x1 = Math.ceil(Math.max(...worlds.map((w) => w.x))) + 2
  const y0 = Math.floor(Math.min(...worlds.map((w) => w.y))) - 2
  const y1 = Math.ceil(Math.max(...worlds.map((w) => w.y))) + 2
  const lines: React.ReactNode[] = []
  for (let x = x0; x <= x1; x += 2) {
    const a = project({ x, y: y0 }, view)
    const b = project({ x, y: y1 }, view)
    lines.push(<line key={`x${x}`} className="grid" x1={a.x} y1={a.y} x2={b.x} y2={b.y} />)
  }
  for (let y = y0; y <= y1; y += 2) {
    const a = project({ x: x0, y }, view)
    const b = project({ x: x1, y }, view)
    lines.push(<line key={`y${y}`} className="grid" x1={a.x} y1={a.y} x2={b.x} y2={b.y} />)
  }
  return <g aria-hidden="true">{lines}</g>
}

// ---- shapes ----------------------------------------------------------------------------------

function Shape({ el, view, world, store }: { el: El; view: View; world: { x: number; y: number }; store: VariableStore }) {
  if (el.type === 'entity') return <Box el={el} view={view} world={world} />
  if (el.type === 'crowd') return <Crowd el={el} store={store} />
  return <QueueSlots el={el} store={store} />
}

/** A box seen from above-front (isometric) or a plain rounded rectangle (flat). Drawn around (0,0). */
function Box({ el, view, world }: { el: Extract<El, { type: 'entity' }>; view: View; world: { x: number; y: number } }) {
  const height = el.variant === 'machine' ? 1.3 : 0.8
  const half = 0.55
  const origin = project(world, view)
  const p = (dx: number, dy: number, z = 0) => {
    const q = project({ x: world.x + dx, y: world.y + dy, z }, view)
    return `${(q.x - origin.x).toFixed(1)},${(q.y - origin.y).toFixed(1)}`
  }
  const cls = `shape ${el.variant}`
  if (view.projection === 'flat') {
    const s = view.scale * half
    return <rect className={`${cls} top`} x={-s} y={-s} width={2 * s} height={2 * s} rx={8} />
  }
  return (
    <g className={cls}>
      <polygon className="side-left" points={[p(-half, half), p(half, half), p(half, half, height), p(-half, half, height)].join(' ')} />
      <polygon className="side-right" points={[p(half, -half), p(half, half), p(half, half, height), p(half, -half, height)].join(' ')} />
      <polygon className="top" points={[p(-half, -half, height), p(half, -half, height), p(half, half, height), p(-half, half, height)].join(' ')} />
    </g>
  )
}

function Crowd({ el, store }: { el: Extract<El, { type: 'crowd' }>; store: VariableStore }) {
  const count = useNumber(store, el.count)
  const n = count === null ? 0 : Math.max(0, Math.round(count))
  const shown = Math.min(n, MAX_FIGURES)
  return (
    <g>
      {Array.from({ length: shown }, (_, i) => {
        const x = (i % 4) * 16 - 24
        const y = -Math.floor(i / 4) * 20 - 6
        return (
          <g key={i} className="person" transform={`translate(${x} ${y})`}>
            <circle cx={0} cy={-9} r={4.5} />
            <rect x={-5} y={-3} width={10} height={11} rx={4} />
          </g>
        )
      })}
      {n > shown && <text className="more" x={34} y={-10}>+{n - shown}</text>}
    </g>
  )
}

function QueueSlots({ el, store }: { el: Extract<El, { type: 'queue' }>; store: VariableStore }) {
  const length = useVariable(store, el.lengthRef)
  const capacity = useNumber(store, el.capacity)
  const filled = typeof length === 'number' ? length : 0
  const total = Math.min(capacity ?? 0, MAX_SLOTS)
  const w = 13
  const gap = 4
  const width = total * (w + gap) - gap
  return (
    <g>
      {Array.from({ length: total }, (_, i) => (
        <rect
          key={i}
          className={i < filled ? 'slot full' : 'slot'}
          x={-width / 2 + i * (w + gap)}
          y={-12}
          width={w}
          height={22}
          rx={3}
        />
      ))}
      {capacity !== null && capacity > MAX_SLOTS && <text className="more" x={width / 2 + 6} y={4}>+{capacity - MAX_SLOTS}</text>}
      {filled > total && <text className="more" x={width / 2 + 6} y={4}>+{filled - total} over</text>}
    </g>
  )
}

// ---- labels and status chips under each element -----------------------------------------------

function Decorations({ el, scene, store, visible }: { el: El; scene: Scene; store: VariableStore; visible: ReadonlySet<string> | null }) {
  const on = (id: string) => visible === null || visible.has(id)
  const statuses = scene.overlays?.statuses?.filter((s) => s.target === el.id && on(s.id)) ?? []
  const labels = scene.overlays?.labels?.filter((l) => l.target === el.id && on(l.id)) ?? []
  const base = el.type === 'crowd' ? 26 : 44
  return (
    <g>
      <text className="element-label" y={base}>{el.label}</text>
      {labels.map((l, i) => (
        <ValueLabel key={l.id} text={l.text} valueRef={l.valueRef} store={store} y={base + 17 + i * 16} />
      ))}
      {statuses.map((s, i) => (
        <StatusChip key={s.id} variableRef={s.variableRef} thresholds={s.thresholds} store={store} y={base + 17 + (labels.length + i) * 16 + 8} />
      ))}
    </g>
  )
}

function ValueLabel({ text, valueRef, store, y }: { text: string; valueRef?: string; store: VariableStore; y: number }) {
  const v = useVariable(store, valueRef)
  return <text className="value-label" y={y}>{valueRef ? `${formatValue(v, 'integer')} ${text}` : text}</text>
}

function StatusChip({
  variableRef,
  thresholds,
  store,
  y,
}: {
  variableRef: string
  thresholds: Threshold[]
  store: VariableStore
  y: number
}) {
  const v = useVariable(store, variableRef)
  const r = rate(v, thresholds)
  if (!r) return null
  const text = `${CATEGORY_SYMBOL[r.category]} ${r.label}`
  const w = text.length * 7.4 + 16
  return (
    <g className={`chip cat-${r.category}`} transform={`translate(0 ${y})`}>
      <rect x={-w / 2} y={-11} width={w} height={20} rx={10} />
      <text y={4}>{text}</text>
    </g>
  )
}

/** A text description for screen readers, kept current as the simulation runs. */
function SceneDescription({ scene, store, visible }: { scene: Scene; store: VariableStore; visible: ReadonlySet<string> | null }) {
  useStoreVersion(store)
  const parts = scene.elements.filter((e) => visible === null || visible.has(e.id)).map((e) => {
    if (e.type === 'queue') {
      const len = store.get(e.lengthRef)
      const cap = typeof e.capacity === 'string' ? store.get(e.capacity) : e.capacity
      return `${e.label}: ${formatValue(len, 'integer')} of ${formatValue(cap, 'integer')} places taken`
    }
    if (e.type === 'crowd') {
      return `${e.label}: ${formatValue(typeof e.count === 'string' ? store.get(e.count) : e.count, 'integer')}`
    }
    const status = scene.overlays?.statuses?.find((s) => s.target === e.id)
    const r = status && rate(store.get(status.variableRef), status.thresholds)
    return r ? `${e.label}: ${r.label}` : e.label
  })
  return <desc id="scene-desc">{parts.join('. ')}.</desc>
}
