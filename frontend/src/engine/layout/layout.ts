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
  const g = new dagre.graphlib.Graph().setGraph({ rankdir: 'LR', nodesep: GAP, ranksep: GAP * 2, edgesep: GAP / 2 }) // dagre's defaults are pixels; ours are world units
  g.setDefaultEdgeLabel(() => ({}))
  const ids = new Set(loose.map((e) => e.id))
  for (const e of loose) g.setNode(e.id, { width: NODE, height: NODE })
  for (const r of scene.relations ?? []) if (ids.has(r.source) && ids.has(r.target)) g.setEdge(r.source, r.target)
  dagre.layout(g)

  // Start to the right of whatever is already placed so nothing lands on top of it; snap to half
  // units so connectors between neighbours run straight along the grid.
  const placed = [...out.values()]
  const right = placed.length ? Math.max(...placed.map((p) => p.x)) + NODE + GAP : 0
  const folded = fold(new Map(loose.map((e) => [e.id, { x: g.node(e.id).x, y: g.node(e.id).y }])))
  const minX = Math.min(...[...folded.values()].map((p) => p.x))
  const minY = Math.min(...[...folded.values()].map((p) => p.y))
  const snap = (v: number) => Math.round(v * 2) / 2
  for (const [id, p] of folded) out.set(id, { x: snap(right + (p.x - minX)), y: snap(p.y - minY) })
}

const COLUMN = 4 // parts in one column of a rank before it splits into another column beside it
const ROW = 5 // ranks in one row before the chain turns back underneath

/**
 * Keeps a laid-out graph roughly square, so it is drawn big enough to read: a tall rank (a hub
 * with many spokes) splits into side-by-side columns, and a long chain of ranks snakes into rows,
 * left to right then right to left, so each rank stays next to the one before it.
 */
export function fold(at: Map<string, World>): Map<string, World> {
  const byX = new Map<number, [string, World][]>()
  for (const [id, p] of at) {
    const x = Math.round(p.x * 2) / 2
    byX.set(x, [...(byX.get(x) ?? []), [id, p]])
  }
  const ranks = [...byX.entries()].sort((a, b) => a[0] - b[0])
  if (ranks.length <= ROW && ranks.every(([, r]) => r.length <= COLUMN)) return at
  const columns: [string, World][][] = []
  for (const [, rank] of ranks) {
    const ordered = rank.sort((a, b) => a[1].y - b[1].y)
    for (let i = 0; i < ordered.length; i += COLUMN) columns.push(ordered.slice(i, i + COLUMN))
  }
  const stepX = NODE + GAP * 2
  const stepY = NODE + GAP + 0.5
  const rowHeight = Math.max(...columns.map((c) => c.length)) * stepY + GAP * 2
  const out = new Map<string, World>()
  columns.forEach((column, c) => {
    const row = Math.floor(c / ROW)
    const across = row % 2 === 0 ? c % ROW : ROW - 1 - (c % ROW)
    const top = ((rowHeight - GAP * 2) / stepY - column.length) * stepY / 2 // a short column sits in the middle of its row
    column.forEach(([id], k) => out.set(id, { x: across * stepX, y: row * rowHeight + top + k * stepY }))
  })
  return out
}
