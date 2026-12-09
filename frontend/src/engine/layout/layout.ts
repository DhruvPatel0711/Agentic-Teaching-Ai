// Places elements on the ground. Authored positions are kept unless they crowd each other; then
// the whole scene is laid out from its connectors, so a model's guessed coordinates never make
// blocks or labels overlap.
// Chosen by scripts/layout-experiment.mjs: Dagre is as good as ELK on the graph sizes the scene
// format allows, 2 to 9 times faster on small graphs, and much smaller to ship.
import dagre from '@dagrejs/dagre'
import type { Scene } from '../schema/types.generated'

export type World = { x: number; y: number }

const NODE = 2 // world units: room for one entity and its label
const GAP = 1.5
/** Closer than this, two elements' shapes or labels collide. */
export const MIN_APART = 1.8
/** Neighbours are spread to at least this far apart, so a long name fits between them. */
export const SPREAD = 4

/** True when two authored positions are too close for their shapes and labels. */
export function crowded(points: readonly World[]): boolean {
  for (let i = 0; i < points.length; i++)
    for (let j = i + 1; j < points.length; j++) if (Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y) < MIN_APART) return true
  return false
}

/** World position of every element: the authored one, or one computed from the connectors. */
export function elementPositions(scene: Scene): Map<string, World> {
  const out = new Map<string, World>()
  const authored = scene.elements.filter((e) => e.position)
  const keep = !crowded(authored.map((e) => e.position!))
  if (keep) for (const e of authored) out.set(e.id, e.position!)
  const loose = keep ? scene.elements.filter((e) => !e.position) : scene.elements
  if (loose.length > 0) place(scene, loose, out)
  return spread(out)
}

/** Scales the whole layout up, keeping its shape, until no two elements are nearer than SPREAD. */
function spread(out: Map<string, World>): Map<string, World> {
  const ps = [...out.values()]
  let near = Infinity
  for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) near = Math.min(near, Math.hypot(ps[i].x - ps[j].x, ps[i].y - ps[j].y))
  if (!(near < SPREAD) || near === 0) return out
  const k = SPREAD / near
  for (const [id, p] of out) out.set(id, { x: Math.round(p.x * k * 2) / 2, y: Math.round(p.y * k * 2) / 2 })
  return out
}

function place(scene: Scene, loose: Scene['elements'], out: Map<string, World>) {
  const g = new dagre.graphlib.Graph().setGraph({ rankdir: 'LR', nodesep: GAP, ranksep: GAP * 2 })
  g.setDefaultEdgeLabel(() => ({}))
  const ids = new Set(loose.map((e) => e.id))
  for (const e of loose) g.setNode(e.id, { width: NODE, height: NODE })
  for (const r of scene.relations ?? []) if (ids.has(r.source) && ids.has(r.target)) g.setEdge(r.source, r.target)
  dagre.layout(g)

  // Start to the right of whatever is already placed so nothing lands on top of it; snap to half
  // units so connectors between neighbours run straight along the grid.
  const placed = [...out.values()]
  const right = placed.length ? Math.max(...placed.map((p) => p.x)) + NODE + GAP : 0
  const minX = Math.min(...loose.map((e) => g.node(e.id).x))
  const minY = Math.min(...loose.map((e) => g.node(e.id).y))
  const snap = (v: number) => Math.round(v * 2) / 2
  for (const e of loose) {
    const n = g.node(e.id)
    out.set(e.id, { x: snap(right + (n.x - minX)), y: snap(n.y - minY) })
  }
}
