import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { HOME, between, drag, panBy, same, target, zoomAt, type Camera } from '../engine/camera/camera'
import { CATEGORY_SYMBOL, formatValue, rate } from '../engine/format/format'
import { elementPositions } from '../engine/layout/layout'
import { along, route } from '../engine/layout/route'
import type { Note } from '../engine/lesson/lesson'
import { depth, project, type Point, type View } from '../engine/projection/projection'
import type { Scene, Threshold } from '../engine/schema/types.generated'
import type { VariableStore } from '../engine/variables/store'
import { GLYPHS } from './glyphs'
import { useNumber, usePrefersReducedMotion, useStoreVersion, useVariable } from './hooks'
import { cardSize, namePill, textWidth, visibleSides, zoneOutline } from './stage3d'

type El = Scene['elements'][number]
type Entity = Extract<El, { type: 'entity' }>

const PACKET_MS = 650
const MAX_PACKETS = 60
const MAX_STAGGER = 6 // a burst of hundreds must not queue up for minutes (found by benchmark D)
const MAX_SLOTS = 20
const MAX_FIGURES = 12
const DEG = Math.PI / 180
const TWEEN_MS = 700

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

/** A view a lesson step asks for. */
export interface CameraPreset {
  yaw?: number
  tilt?: number
  zoom?: number
  focus?: readonly string[]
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
  /** Where the lesson step wants the camera; the learner can still turn the scene. */
  camera?: CameraPreset | null
  /** Small cards pinned to elements during this step. */
  notes?: readonly Note[]
  /** Connectors whose tags show now; null shows every tag. */
  tagged?: ReadonlySet<string> | null
  /** Drawn over the stage: numbers, legend and so on. */
  children?: ReactNode
}

/** The default height of each shape, in world units; connectors and notes attach to it. */
const HEIGHT: Record<string, number> = { block: 0.8, machine: 1.3, cylinder: 1.0, monitor: 1.1, person: 0.9, cloud: 1.0, figure: 0.6 }
const heightOf = (e: El) => (e.type === 'entity' ? (HEIGHT[e.variant] ?? 0.8) : 0.6)
const DEFAULT_TONE: Record<string, string> = { block: 'neutral', machine: 'green', cylinder: 'blue', monitor: 'neutral', person: 'orange', cloud: 'blue', figure: 'green' }
const toneOf = (e: El) => (e.type === 'entity' ? (e.tone ?? DEFAULT_TONE[e.variant] ?? 'neutral') : 'neutral')

export function SceneView({ scene, store, packets: source, visible = null, highlight = null, selected = null, onSelect, camera: preset = null, notes = [], tagged = null, children }: Props) {
  const shown = (id: string) => visible === null || visible.has(id)
  const projection = scene.stage?.projection ?? 'isometric'
  const reduced = usePrefersReducedMotion()
  const baseScale = projection === 'flat' ? 64 : 34

  // ---- where things are on the ground ---------------------------------------------------------
  const positions = useMemo(() => elementPositions(scene), [scene])
  const pivot = useMemo(() => {
    const ps = scene.elements.map((e) => positions.get(e.id) ?? { x: 0, y: 0 })
    return { x: ps.reduce((a, p) => a + p.x, 0) / Math.max(ps.length, 1), y: ps.reduce((a, p) => a + p.y, 0) / Math.max(ps.length, 1) }
  }, [scene, positions])

  // ---- the camera -------------------------------------------------------------------------------
  const base: Camera = useMemo(() => ({ ...HOME, yaw: scene.stage?.yaw ?? 0 }), [scene])
  const [cam, setCam] = useState<Camera>(base)
  const camRef = useRef(cam)
  useEffect(() => {
    camRef.current = cam
  }, [cam])
  const goal = useMemo(() => target(base, preset ?? undefined), [base, preset])

  const viewFor = (c: Camera): View => ({
    projection,
    scale: baseScale,
    heightScale: 30,
    yaw: projection === 'flat' ? 0 : c.yaw * DEG,
    pivot,
    tilt: c.tilt,
  })
  const view = viewFor(cam)

  // The picture's frame is centred on the pivot and wide enough for the scene seen from every
  // side, so turning never clips it and the scene always sits in the middle.
  const frame = useMemo(() => {
    const c = project({ ...pivot, z: 0 }, { projection, scale: baseScale, heightScale: 30, pivot, tilt: 0.5 })
    let halfW = 80
    let up = 70
    let down = 60
    for (let yaw = 0; yaw < 360; yaw += 15) {
      const v: View = { projection, scale: baseScale, heightScale: 30, yaw: yaw * DEG, pivot, tilt: 0.5 }
      for (const e of scene.elements) {
        const w = positions.get(e.id) ?? { x: 0, y: 0 }
        const foot = project(w, v)
        const top = project({ ...w, z: 1.7 }, v)
        halfW = Math.max(halfW, Math.abs(foot.x - c.x) + 70)
        up = Math.max(up, c.y - top.y + 30)
        down = Math.max(down, foot.y - c.y + 90)
      }
      if (projection === 'flat') break
    }
    const half = Math.max(up, down) // symmetric, so the middle of the frame is the middle of the scene
    return { minX: c.x - halfW, minY: c.y - half, w: halfW * 2, h: half * 2, cx: c.x, cy: c.y }
  }, [scene, positions, pivot, projection, baseScale])

  const at = new Map<string, { world: { x: number; y: number }; screen: Point; depth: number }>()
  scene.elements.forEach((e) => {
    const world = positions.get(e.id) ?? { x: 0, y: 0 }
    at.set(e.id, { world, screen: project(world, view), depth: depth(world, view) })
  })

  // zones drawn: one around every element marks nothing apart, and would cover the whole floor
  const zonesShown = () => (scene.zones ?? []).filter((z) => shown(z.id) && !scene.elements.every((e) => z.members.includes(e.id)))
  const zoneRings = (z: NonNullable<Scene['zones']>[number], v: View) => {
    const at = (ids: readonly string[]) => ids.flatMap((m) => (positions.has(m) ? [[positions.get(m)!.x, positions.get(m)!.y] as const] : []))
    return zoneOutline(at(z.members), at(scene.elements.map((e) => e.id).filter((id) => !z.members.includes(id))))
      .filter((r) => r.length >= 3)
      .map((r) => r.map(([x, y]) => project({ x, y }, v)))
  }

  // A view never crops what is on screen: zoom out and slide until every shape and name fits.
  const fitIn = (c: Camera): Camera => {
    const v = viewFor(c)
    const els = scene.elements.filter((e) => shown(e.id) && positions.has(e.id))
    if (!els.length) return c
    // each part with half its name's width either side; each zone with its name off its left corner
    const sides = els.map((e) => ({ p: project(positions.get(e.id)!, v), half: Math.max(70, namePill(e.label).w / 2 + 8) }))
    const zoneNames = zonesShown().flatMap((z) => {
      const corner = zoneRings(z, v).flat().reduce<Point | null>((a, p) => (!a || p.x < a.x ? p : a), null)
      return corner ? [corner.x - textWidth(z.label, 11.5) - 30] : []
    })
    const b = {
      x0: Math.min(...sides.map((s) => s.p.x - s.half), ...zoneNames),
      x1: Math.max(...sides.map((s) => s.p.x + s.half)),
      y0: Math.min(...sides.map((s) => s.p.y)) - 160, // room above for the legend and numbers over the corners
      y1: Math.max(...sides.map((s) => s.p.y)) + 84 + 40, // below for a two-line name pill and the hint line
    }
    const zoom = Math.min(c.zoom, frame.w / (b.x1 - b.x0), frame.h / (b.y1 - b.y0))
    // screen = c + pan + zoom * (p - c); keep [b0, b1] inside [frame.min, frame.min + size]
    const fit = (pan: number, mid: number, b0: number, b1: number, min: number, size: number) =>
      Math.min(Math.max(pan, min - mid - zoom * (b0 - mid)), min + size - mid - zoom * (b1 - mid))
    return { ...c, zoom, panX: fit(c.panX, frame.cx, b.x0, b.x1, frame.minX, frame.w), panY: fit(c.panY, frame.cy, b.y0, b.y1, frame.minY, frame.h) }
  }

  // A step's view: glide there (or jump when motion is reduced). Focus brings its elements to the middle.
  const firstView = useRef(true)
  const presetKey = JSON.stringify(preset)
  useEffect(() => {
    let end = goal
    if (preset?.focus?.length) {
      const gv = viewFor(goal)
      const ps = preset.focus.flatMap((id) => (positions.has(id) ? [project(positions.get(id)!, gv)] : []))
      if (ps.length) {
        const fx = ps.reduce((a, p) => a + p.x, 0) / ps.length
        const fy = ps.reduce((a, p) => a + p.y, 0) / ps.length
        // 60% of the way: the focus is brought towards the middle but the rest of the scene stays in view
        end = { ...goal, panX: -0.6 * goal.zoom * (fx - frame.cx), panY: -0.6 * goal.zoom * (fy - frame.cy) }
      }
    }
    end = fitIn(end)
    // a scene opens already in place; only later step changes glide
    if (reduced || firstView.current) {
      firstView.current = false
      setCam(end)
      return
    }
    const from = camRef.current
    if (same(from, end)) return
    let raf = 0
    const t0 = performance.now()
    const tick = (now: number) => {
      const t = Math.min(1, (now - t0) / TWEEN_MS)
      setCam(between(from, end, t))
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a step view is applied once per change of the step's view or of what is on screen
  }, [presetKey, scene, reduced, visible?.size])

  // ---- the learner moves the view -------------------------------------------------------------------
  const svg = useRef<SVGSVGElement>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const gesture = useRef({ moved: 0, pinch: 0 })
  const unit = () => {
    const r = svg.current?.getBoundingClientRect()
    return r && r.width > 0 ? frame.w / r.width : 1
  }
  const fromCentre = (clientX: number, clientY: number) => {
    const r = svg.current!.getBoundingClientRect()
    const k = frame.w / r.width
    return { x: (clientX - r.left - r.width / 2) * k, y: (clientY - r.top - r.height / 2) * k }
  }
  const onPointerDown = (e: React.PointerEvent) => {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    gesture.current = { moved: 0, pinch: 0 }
    svg.current?.setPointerCapture?.(e.pointerId)
  }
  const onPointerMove = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId)
    if (!prev) return
    const dx = e.clientX - prev.x
    const dy = e.clientY - prev.y
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    gesture.current.moved += Math.abs(dx) + Math.abs(dy)
    if (pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()]
      const d = Math.hypot(a.x - b.x, a.y - b.y)
      if (gesture.current.pinch > 0 && d > 0) setCam((c) => zoomAt(c, d / gesture.current.pinch, fromCentre((a.x + b.x) / 2, (a.y + b.y) / 2)))
      gesture.current.pinch = d
      return
    }
    if (gesture.current.moved < 4 && !same(camRef.current, cam)) return
    if (e.shiftKey || e.buttons === 2 || e.buttons === 4) setCam((c) => panBy(c, dx * unit(), dy * unit()))
    else setCam((c) => fitIn(drag(c, dx, dy))) // turning never swings a block out of the picture
  }
  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId)
    gesture.current.pinch = 0
    svg.current?.releasePointerCapture?.(e.pointerId)
  }
  useEffect(() => {
    const el = svg.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      setCam((c) => zoomAt(c, Math.exp(-e.deltaY * 0.0015), fromCentre(e.clientX, e.clientY)))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fromCentre only reads the frame, which changes with the scene
  }, [frame.w])
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.target !== e.currentTarget) return
    const step = e.shiftKey ? 5 : 15
    if (e.shiftKey && e.key.startsWith('Arrow')) {
      e.preventDefault()
      setCam((c) => fitIn(drag(c, e.key === 'ArrowLeft' ? -step / 0.4 : e.key === 'ArrowRight' ? step / 0.4 : 0, e.key === 'ArrowUp' ? -20 : e.key === 'ArrowDown' ? 20 : 0)))
    } else if (e.key === '+' || e.key === '=') setCam((c) => zoomAt(c, 1.15, { x: 0, y: 0 }))
    else if (e.key === '-') setCam((c) => zoomAt(c, 1 / 1.15, { x: 0, y: 0 }))
    else if (e.key === '0') setCam(fitIn(goal))
  }
  const dirty = !same(cam, fitIn(goal)) && !(preset?.focus?.length) // home is the step's view, fitted to what is on screen
  const dragged = () => gesture.current.moved >= 4

  // ---- packets: a dot travels along a connector when the matching event happens ------------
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
    let frameId = 0
    const loop = () => {
      const t = performance.now()
      setNow(t)
      setPackets((old) => {
        const alive = old.filter((p) => t - p.born < PACKET_MS)
        return alive.length === old.length ? old : alive
      })
      frameId = requestAnimationFrame(loop)
    }
    frameId = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frameId)
  }, [moving])

  const ordered = [...scene.elements].sort((a, b) => (at.get(a.id)?.depth ?? 0) - (at.get(b.id)?.depth ?? 0))
  // each connector's right-angle path on the ground, in screen points
  const paths = new Map<string, Point[]>()
  for (const r of scene.relations ?? []) {
    const a = positions.get(r.source)
    const b = positions.get(r.target)
    if (!a || !b || r.source === r.target) continue
    const others = scene.elements.filter((e) => e.id !== r.source && e.id !== r.target).flatMap((e) => (positions.has(e.id) ? [positions.get(e.id)!] : []))
    // each further connector between the same two elements (either way) runs in its own lane beside the others
    const pair = (o: { source: string; target: string }) => [o.source, o.target].sort().join('|')
    const lane = 0.3 * (scene.relations ?? []).filter((o) => o !== r && pair(o) === pair(r) && paths.has(o.id)).length
    paths.set(r.id, route(a, b, others).map((w) => project({ x: w.x + lane, y: w.y + lane, z: 0.02 }, view)))
  }

  // connector tags take the first spot along their path that covers no other tag, shape or element name
  type Box = { x: number; y: number; w: number; h: number; id?: string }
  const taken: Box[] = scene.elements.filter((e) => shown(e.id) && at.has(e.id)).flatMap((e) => {
    const s = at.get(e.id)!.screen
    const tall = heightOf(e) * 30
    return [
      { x: s.x, y: s.y + (e.type === 'crowd' ? 22 : 40) + (namePill(e.label).h - 22) / 2, w: namePill(e.label).w, h: namePill(e.label).h - 4, id: e.id },
      { x: s.x, y: s.y - tall / 2, w: 76, h: tall + 30, id: e.id },
    ]
  })
  // the legend and the numbers are drawn over the picture's top corners, and nothing should leave the picture:
  // those areas, taken back through the camera into drawing units, are taken too
  const back = (x: number, y: number) => ({ x: frame.cx + (x - frame.cx - cam.panX) / cam.zoom, y: frame.cy + (y - frame.cy - cam.panY) / cam.zoom })
  const area = (x0: number, y0: number, x1: number, y1: number): Box => {
    const a = back(x0, y0)
    const b = back(x1, y1)
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, w: b.x - a.x, h: b.y - a.y }
  }
  const { minX, minY, w: fw, h: fh } = frame
  taken.push(
    area(minX, minY, minX + 230, minY + 90), // legend
    area(minX + fw - 240, minY, minX + fw, minY + 100), // numbers
    area(minX - 400, minY - 400, minX, minY + fh + 400), area(minX + fw, minY - 400, minX + fw + 400, minY + fh + 400),
    area(minX, minY - 400, minX + fw, minY), area(minX, minY + fh - 24, minX + fw, minY + fh + 400), // outside, and the hint line
  )
  const clash = (a: Box, b: Box) => Math.abs(a.x - b.x) * 2 < a.w + b.w && Math.abs(a.y - b.y) * 2 < a.h + b.h
  const overlap = (a: Box, b: Box) => Math.max(0, (a.w + b.w) / 2 - Math.abs(a.x - b.x)) * Math.max(0, (a.h + b.h) / 2 - Math.abs(a.y - b.y))
  /** The candidate covering the least of what is already placed (the first free one when there is one). */
  const leastCovering = <T,>(tries: T[], box: (t: T) => Box, against: Box[]) => {
    let best = tries[0]
    let least = Infinity
    for (const t of tries) {
      const b = box(t)
      const area = against.reduce((sum, o) => sum + overlap(o, b), 0)
      if (area < least) [best, least] = [t, area]
      if (area === 0) break
    }
    return best
  }
  const tags = new Map<string, Point>()
  const tagBoxes = new Set<Box>()
  for (const r of scene.relations ?? []) {
    const pts = paths.get(r.id)
    if (!r.label || !pts || !shown(r.id) || (tagged && !tagged.has(r.id))) continue
    const w = textWidth(r.label, 11) + 14
    const spots = [0, 20, -20, 40, -40, 60, -60].flatMap((dy) => [0.5, 0.35, 0.65, 0.2, 0.8, 0.1, 0.9].map((t) => {
      const c = along(pts, t)
      return { x: c.x, y: c.y + dy }
    }))
    // where no spot is free, keep clear of the other tags first, then cover as little as possible
    const free = spots.filter((c) => ![...tagBoxes].some((b) => clash(b, { ...c, w, h: 18 })))
    const spot = leastCovering(free.length ? free : spots, (c) => ({ ...c, w, h: 18 }), taken)
    const box = { ...spot, w, h: 18 }
    taken.push(box)
    tagBoxes.add(box)
    tags.set(r.id, spot)
  }

  // a note card sits above its element, or beside or higher where that covers no other name, shape or tag
  const notePlaces = notes.map((n) => {
    const el = scene.elements.find((e) => e.id === n.target)
    const a = at.get(n.target)
    if (!el || !a || !shown(n.target)) return null
    const top = project({ ...a.world, z: heightOf(el) + 0.4 }, view)
    const { w, h } = cardSize(n.title, n.lines)
    const others = taken.filter((b) => b.id !== n.target)
    const tries = [0, -40, -80, -120].flatMap((lift) => [0, -(w / 2 + 40), w / 2 + 40, -(w + 60), w + 60].map((dx) => ({ dx, lift })))
    const ok = leastCovering(tries, ({ dx, lift }) => ({ x: top.x + dx, y: top.y + lift - h / 2 - 4, w, h }), others)
    taken.push({ x: top.x + ok.dx, y: top.y + ok.lift - h / 2 - 4, w, h })
    return { top, w, h, ...ok }
  })
  const toneOfRelation = (r: NonNullable<Scene['relations']>[number]) => r.tone ?? 'neutral'

  return (
    <div className={`stage3d${dirty ? ' moved' : ''}`}>
      <svg
        ref={svg}
        className={`scene${highlight?.effect === 'spotlight' && highlight.ids.size > 0 ? ' spot' : ''}`}
        preserveAspectRatio="xMidYMid meet"
        viewBox={`${frame.minX} ${frame.minY} ${frame.w} ${frame.h}`}
        role="group"
        aria-labelledby="scene-title scene-desc"
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={() => setCam(fitIn(goal))}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={onKeyDown}
      >
        <title id="scene-title">{scene.metadata.title}</title>
        <SceneDescription scene={scene} store={store} visible={visible} />
        <defs>
          <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto">
            <path d="M0,0 L10,5 L0,10 z" className="arrow-head" />
          </marker>
          {/* the floor grid fades out towards the edges */}
          <radialGradient id="grid-fade"><stop offset="0.35" stopColor="#fff" /><stop offset="1" stopColor="#000" /></radialGradient>
          <mask id="grid-mask" maskContentUnits="objectBoundingBox"><rect width="1" height="1" fill="url(#grid-fade)" /></mask>
        </defs>
        <g transform={`translate(${frame.cx + cam.panX} ${frame.cy + cam.panY}) scale(${cam.zoom}) translate(${-frame.cx} ${-frame.cy})`}>
          {scene.stage?.grid !== false && <Grid at={at} view={view} />}

          {zonesShown().map((z) => {
            const rings = zoneRings(z, view)
            if (rings.length === 0) return null
            const all = rings.flat()
            const left = all.reduce((a, p) => (p.x < a.x ? p : a), all[0]) // its name sits off the left corner, clear of the names inside
            const w = textWidth(z.label, 11.5) + 16
            return (
              <g key={z.id} className={`zone tone-${z.tone ?? 'neutral'}`}>
                <path fillRule="evenodd" d={rings.map((r) => `M${r.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' L')} Z`).join(' ')} />
                <g className="pill" transform={`translate(${left.x - 6 - w / 2} ${left.y})`}>
                  <rect x={-w / 2} y={-10} width={w} height={20} rx={10} />
                  <text y={4}>{z.label}</text>
                </g>
              </g>
            )
          })}

          {(scene.relations ?? []).filter((r) => shown(r.id)).map((r) => {
            const pts = paths.get(r.id)
            if (!pts) return null
            return (
              <g key={r.id} className={`link tone-${toneOfRelation(r)}`}>
                <polyline className="connector" fill="none" strokeLinejoin="round" points={pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')} />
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
                onClick={onSelect ? () => { if (!dragged()) onSelect(selected === e.id ? null : e.id) } : undefined}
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
                transform={`translate(${place.screen.x} ${place.screen.y})`}
              >
                {lit && <ellipse className="halo" cx={0} cy={6} rx={58} ry={31} />}
                {onSelect && <ellipse className="halo-sel" cx={0} cy={6} rx={62} ry={34} />}
                <Shape el={e} view={view} world={place.world} store={store} />
                <Decorations el={e} scene={scene} store={store} visible={visible} />
              </g>
            )
          })}

          {/* arrowheads go above the shapes: one arriving from behind a block would be hidden by it */}
          {(scene.relations ?? []).filter((r) => shown(r.id) && paths.has(r.id)).map((r) => {
            const pts = paths.get(r.id)!
            const q = pts[pts.length - 1]
            const p = pts[pts.length - 2]
            const len = Math.hypot(q.x - p.x, q.y - p.y) || 1
            const tag = tags.get(r.id)
            const w = r.label ? textWidth(r.label, 11) + 14 : 0
            return (
              <g key={r.id} className={`link tone-${toneOfRelation(r)}`}>
                <path className="connector-tip" d={`M${q.x - (q.x - p.x) / len},${q.y - (q.y - p.y) / len} L${q.x},${q.y}`} markerEnd="url(#arrow)" />
                {r.label && tag && (
                  <g className="connector-chip" transform={`translate(${tag.x} ${tag.y})`}>
                    <rect x={-w / 2} y={-9} width={w} height={18} rx={9} />
                    <text className="connector-label" y={4}>{r.label}</text>
                  </g>
                )}
              </g>
            )
          })}

          {packets.map((pk) => {
            const r = scene.relations?.find((x) => x.id === pk.connectorId)
            const pts = paths.get(pk.connectorId)
            if (!r || !pts || !shown(pk.connectorId)) return null
            if (now < pk.born) return null // waiting its turn
            const c = along(pts, (now - pk.born) / PACKET_MS)
            return <circle key={pk.key} className={`packet tone-${toneOfRelation(r)}`} r={5} cx={c.x} cy={c.y - 4} />
          })}

          {notes.map((n, i) => {
            const at = notePlaces[i]
            if (!at) return null
            const { top, w, h, dx, lift } = at
            return (
              <g key={`${n.target}${i}`} className={`note tone-${n.tone}`} transform={`translate(${top.x + dx} ${top.y + lift})`}>
                <line x1={-dx} y1={-lift} x2={0} y2={-4} />
                <rect x={-w / 2} y={-h - 4} width={w} height={h} rx={8} />
                {n.title && <text className="note-title" x={-w / 2 + 10} y={-h + 14}>{n.title}</text>}
                {n.lines.map((l, k) => (
                  <text key={k} className="note-line" x={-w / 2 + 10} y={-h + 14 + (n.title ? 18 : 0) + k * 15}>{l}</text>
                ))}
              </g>
            )
          })}
        </g>
      </svg>
      <div className="stage-hint" aria-hidden="true">drag to turn · shift-drag to move · scroll to zoom · double-click to reset</div>
      {dirty && (
        <button type="button" className="reset-view" onClick={() => setCam(fitIn(goal))}>
          Reset view
        </button>
      )}
      {children}
    </div>
  )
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
  return <g aria-hidden="true" mask="url(#grid-mask)">{lines}</g>
}

// ---- shapes ----------------------------------------------------------------------------------

function Shape({ el, view, world, store }: { el: El; view: View; world: { x: number; y: number }; store: VariableStore }) {
  if (el.type === 'entity') return <Solid el={el} view={view} world={world} />
  if (el.type === 'crowd') return <Crowd el={el} store={store} />
  return <QueueSlots el={el} store={store} />
}

/** A symbol on a shape, drawn upright so it stays readable however the scene is turned. */
function Glyph({ name, y, size = 18 }: { name?: string; y: number; size?: number }) {
  const Icon = name ? GLYPHS[name] : undefined
  if (!Icon) return null
  return <Icon className="glyph" x={-size / 2} y={y - size / 2} width={size} height={size} strokeWidth={1.6} aria-hidden="true" />
}

function Solid({ el, view, world }: { el: Entity; view: View; world: { x: number; y: number } }) {
  const tone = `tone-${toneOf(el)}`
  const origin = project(world, view)
  const p = (dx: number, dy: number, z = 0) => {
    const q = project({ x: world.x + dx, y: world.y + dy, z }, view)
    return `${(q.x - origin.x).toFixed(1)},${(q.y - origin.y).toFixed(1)}`
  }
  const topY = (z: number) => project({ ...world, z }, view).y - origin.y
  const height = HEIGHT[el.variant] ?? 0.8

  if (view.projection === 'flat') {
    const s = view.scale * 0.55
    if (el.variant === 'figure') {
      // a part of a natural process: a round badge with a large symbol, a soft ring around it
      return (
        <g className={`shape figure ${tone}`}>
          <circle className="ring" r={s + 6} />
          <circle className="top" r={s} />
          <Glyph name={el.icon} y={0} size={34} />
        </g>
      )
    }
    return (
      <g className={`shape ${el.variant} ${tone}`}>
        <rect className="top" x={-s} y={-s} width={2 * s} height={2 * s} rx={8} />
        <Glyph name={el.icon} y={0} size={22} />
      </g>
    )
  }

  if (el.variant === 'figure') {
    // turned in a 3D scene, a figure is a low round token with its symbol standing above it
    const rx = 0.5 * view.scale * Math.SQRT2
    const ry = rx * (view.tilt ?? 0.5)
    const t1 = topY(0.25)
    return (
      <g className={`shape figure ${tone}`}>
        <ellipse className="contact" cx={0} cy={ry * 0.35} rx={rx * 1.1} ry={ry * 1.1} />
        <path className="side-left" d={`M${-rx},${t1} L${-rx},0 A${rx},${ry} 0 0 0 ${rx},0 L${rx},${t1} Z`} />
        <ellipse className="top" cx={0} cy={t1} rx={rx} ry={ry} />
        <Glyph name={el.icon} y={topY(0.6)} size={26} />
      </g>
    )
  }

  if (el.variant === 'person') {
    return (
      <g className={`shape person ${tone}`}>
        <ellipse className="shadow" cx={0} cy={4} rx={13} ry={5} />
        <rect className="body" x={-9} y={-24} width={18} height={26} rx={8} />
        <circle className="head" cx={0} cy={-33} r={8} />
        <Glyph name={el.icon} y={-12} size={12} />
      </g>
    )
  }

  if (el.variant === 'cloud') {
    return (
      <g className={`shape cloud ${tone}`} transform="translate(0 -18)">
        <path className="top" d="M-26,10 a12,12 0 0 1 4,-23 a16,16 0 0 1 30,-4 a13,13 0 0 1 20,14 a10,10 0 0 1 -4,13 z" />
        <Glyph name={el.icon} y={-2} size={20} />
      </g>
    )
  }

  const contact = (half: number) => (
    <ellipse className="contact" cx={0} cy={view.scale * half * (view.tilt ?? 0.5) * 0.5} rx={view.scale * half * Math.SQRT2 * 1.12} ry={view.scale * half * Math.SQRT2 * (view.tilt ?? 0.5) * 1.12} />
  )

  // Figures are built like Isometric's (MIT, github.com/Abhishek-Mallick/Isometric): small parts stacked
  // bottom to top, so the order stays right however the scene is turned, plus a few line details.
  if (el.variant === 'cylinder') {
    // a database: three disks with a thin gap, each with a lamp on the side nearest the viewer
    const rx = 0.5 * view.scale * Math.SQRT2
    const ry = rx * (view.tilt ?? 0.5)
    const disk = (height - 0.08) / 3
    return (
      <g className={`shape cylinder ${tone}`}>
        <ellipse className="contact" cx={0} cy={ry * 0.35} rx={rx * 1.1} ry={ry * 1.1} />
        {[0, 1, 2].map((k) => {
          const t0 = topY(k * (disk + 0.04))
          const t1 = topY(k * (disk + 0.04) + disk)
          return (
            <g key={k}>
              <path className="side-left" d={`M${-rx},${t1} L${-rx},${t0} A${rx},${ry} 0 0 0 ${rx},${t0} L${rx},${t1} Z`} />
              <ellipse className="top" cx={0} cy={t1} rx={rx} ry={ry} />
              <circle className="led" cx={rx * 0.5} cy={(t0 + t1) / 2 + ry * 0.87} r={1.6} />
            </g>
          )
        })}
        <ellipse className="detail" cx={0} cy={topY(height - 0.04)} rx={rx * 0.78} ry={ry * 0.78} />
        <Glyph name={el.icon} y={topY(height - 0.04)} size={16} />
      </g>
    )
  }

  if (el.variant === 'machine') {
    // a server: an open rack of four units on a base, each unit with two lights on its visible faces
    const unit = 0.26
    const units = [0, 1, 2, 3].map((k) => 0.07 + k * (unit + 0.03))
    return (
      <g className={`shape machine ${tone}`}>
        {contact(0.56)}
        <Box view={view} p={p} hx={0.56} hy={0.56} z0={0} z1={0.06} />
        {units.map((z0) => (
          <g key={z0}>
            <Box view={view} p={p} hx={0.5} hy={0.5} z0={z0} z1={z0 + unit} />
            {visibleSides(view, 0.5, 0.5).map((s, i) =>
              [0.14, 0.24].map((t) => {
                const q = project({ x: world.x + s.from[0] + (s.to[0] - s.from[0]) * t, y: world.y + s.from[1] + (s.to[1] - s.from[1]) * t, z: z0 + unit / 2 }, view)
                return <circle key={`${i}${t}`} className="led" cx={q.x - origin.x} cy={q.y - origin.y} r={1.5} />
              }),
            )}
          </g>
        ))}
        <Box view={view} p={p} hx={0.56} hy={0.56} z0={height - 0.07} z1={height} />
        <Glyph name={el.icon} y={topY(height)} size={18} />
      </g>
    )
  }

  if (el.variant === 'monitor') {
    // a screen on a stand: a foot, a neck and a thin panel whose visible broad face is lit
    const panel = 0.62
    const thin = 0.07
    const z0 = 0.3
    return (
      <g className={`shape monitor ${tone}`}>
        {contact(0.3)}
        <Box view={view} p={p} hx={0.3} hy={0.22} z0={0} z1={0.06} />
        <Box view={view} p={p} hx={0.05} hy={0.05} z0={0.06} z1={z0} />
        <Box view={view} p={p} hx={panel} hy={thin} z0={z0} z1={height} />
        {visibleSides(view, panel, thin)
          .filter((s) => Math.abs(s.to[0] - s.from[0]) > Math.abs(s.to[1] - s.from[1]))
          .map((s, i) => {
            const a = (t: number, z: number) => p(s.from[0] + (s.to[0] - s.from[0]) * t, s.from[1], z)
            return <polygon key={i} className="screen" points={[a(0.07, z0 + 0.06), a(0.93, z0 + 0.06), a(0.93, height - 0.06), a(0.07, height - 0.06)].join(' ')} />
          })}
        <Glyph name={el.icon} y={topY((z0 + height) / 2)} size={20} />
      </g>
    )
  }

  // a block: a body on a slightly wider plinth, its top inset with a bevel line
  return (
    <g className={`shape ${el.variant} ${tone}`}>
      {contact(0.58)}
      <Box view={view} p={p} hx={0.58} hy={0.58} z0={0} z1={0.07} />
      <Box view={view} p={p} hx={0.52} hy={0.52} z0={0.07} z1={height} />
      <polygon className="detail" points={[p(-0.42, -0.42, height), p(0.42, -0.42, height), p(0.42, 0.42, height), p(-0.42, 0.42, height)].join(' ')} />
      <Glyph name={el.icon} y={topY(height)} size={18} />
    </g>
  )
}

/** An upright box centred on the element, from height z0 to z1: its two visible sides and its top. */
function Box({ view, p, hx, hy, z0, z1 }: { view: View; p: (dx: number, dy: number, z?: number) => string; hx: number; hy: number; z0: number; z1: number }) {
  return (
    <>
      {visibleSides(view, hx, hy).map((s, i) => (
        <polygon
          key={i}
          className={s.shade === 'left' ? 'side-left' : 'side-right'}
          points={[p(s.from[0], s.from[1], z0), p(s.to[0], s.to[1], z0), p(s.to[0], s.to[1], z1), p(s.from[0], s.from[1], z1)].join(' ')}
        />
      ))}
      <polygon className="top" points={[p(-hx, -hy, z1), p(hx, -hy, z1), p(hx, hy, z1), p(-hx, hy, z1)].join(' ')} />
    </>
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
  const name = namePill(el.label)
  const more = name.h - 22 // a name on two lines pushes what sits under it down
  return (
    <g>
      <g className="pill element-pill" transform={`translate(0 ${base - 4})`}>
        <rect x={-name.w / 2} y={-11} width={name.w} height={name.h} rx={11} />
        <text className="element-label" y={4}>
          {name.lines.map((l, i) => <tspan key={i} x={0} dy={i ? 15 : 0}>{i ? ` ${l}` : l}</tspan>)}
        </text>
      </g>
      {labels.map((l, i) => (
        <ValueLabel key={l.id} text={l.text} valueRef={l.valueRef} store={store} y={base + 17 + more + i * 16} />
      ))}
      {statuses.map((s, i) => (
        <StatusChip key={s.id} variableRef={s.variableRef} thresholds={s.thresholds} store={store} y={base + 17 + more + (labels.length + i) * 16 + 8} />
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
