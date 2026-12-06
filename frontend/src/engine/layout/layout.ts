// Places elements that have no position. Authored positions are never moved.
// Chosen by scripts/layout-experiment.mjs: Dagre is as good as ELK on the graph sizes the scene
// format allows, 2 to 9 times faster on small graphs, and much smaller to ship.
import dagre from '@dagrejs/dagre'
import type { Scene } from '../schema/types.generated'

export type World = { x: number; y: number }

const NODE = 2 // world units: room for one entity and its label
const GAP = 1.5

/** World position of every element: the authored one, or one computed from the connectors. */
export function elementPositions(scene: Scene): Map<string, World> {
  const out = new Map<string, World>()
  const loose = scene.elements.filter((e) => !e.position)
  for (const e of scene.elements) if (e.position) out.set(e.id, e.position)
  if (loose.length === 0) return out

  const g = new dagre.graphlib.Graph().setGraph({ rankdir: 'LR', nodesep: GAP, ranksep: GAP * 2 })
  g.setDefaultEdgeLabel(() => ({}))
  const ids = new Set(loose.map((e) => e.id))
  for (const e of loose) g.setNode(e.id, { width: NODE, height: NODE })
  for (const r of scene.relations ?? []) if (ids.has(r.source) && ids.has(r.target)) g.setEdge(r.source, r.target)
  dagre.layout(g)

  // Start to the right of whatever is already placed so nothing lands on top of it.
  const placed = [...out.values()]
  const right = placed.length ? Math.max(...placed.map((p) => p.x)) + NODE + GAP : 0
  const minX = Math.min(...loose.map((e) => g.node(e.id).x))
  const minY = Math.min(...loose.map((e) => g.node(e.id).y))
  for (const e of loose) {
    const n = g.node(e.id)
    out.set(e.id, { x: right + (n.x - minX), y: n.y - minY })
  }
  return out
}
