// Experiment: how fast and how good are Dagre and ELK on graphs the scene format allows
// (up to 200 elements, 400 relations)? Run:  node scripts/layout-experiment.mjs
import dagre from '@dagrejs/dagre'
import ELK from 'elkjs/lib/elk.bundled.js'

function graph(n, extra) {
  const nodes = Array.from({ length: n }, (_, i) => ({ id: `n${i}`, width: 80, height: 50 }))
  const edges = []
  for (let i = 1; i < n; i++) edges.push([`n${Math.floor((i - 1) / 2)}`, `n${i}`]) // a tree
  for (let k = 0; k < extra; k++) edges.push([`n${(k * 7) % n}`, `n${(k * 13 + 5) % n}`]) // cross links
  return { nodes, edges: edges.filter(([a, b]) => a !== b) }
}

function crossings(pos, edges) {
  // count edge pairs whose straight segments intersect (a quality measure: fewer is better)
  const seg = edges.map(([a, b]) => [pos[a], pos[b]])
  const ccw = (p, q, r) => (r.y - p.y) * (q.x - p.x) > (q.y - p.y) * (r.x - p.x)
  let c = 0
  for (let i = 0; i < seg.length; i++) for (let j = i + 1; j < seg.length; j++) {
    const [a, b] = seg[i], [d, e] = seg[j]
    if (a === d || a === e || b === d || b === e) continue
    if (ccw(a, d, e) !== ccw(b, d, e) && ccw(a, b, d) !== ccw(a, b, e)) c++
  }
  return c
}

for (const [n, extra] of [[10, 3], [50, 20], [100, 60], [200, 120]]) {
  const { nodes, edges } = graph(n, extra)
  let t = performance.now()
  const g = new dagre.graphlib.Graph().setGraph({ rankdir: 'LR', nodesep: 30, ranksep: 60 }).setDefaultEdgeLabel(() => ({}))
  nodes.forEach((v) => g.setNode(v.id, { width: v.width, height: v.height }))
  edges.forEach(([a, b]) => g.setEdge(a, b))
  dagre.layout(g)
  const dMs = performance.now() - t
  const dPos = Object.fromEntries(nodes.map((v) => [v.id, { x: g.node(v.id).x, y: g.node(v.id).y }]))

  const elk = new ELK()
  t = performance.now()
  const out = await elk.layout({
    id: 'root', layoutOptions: { 'elk.algorithm': 'layered', 'elk.direction': 'RIGHT' },
    children: nodes, edges: edges.map(([a, b], i) => ({ id: `e${i}`, sources: [a], targets: [b] })),
  })
  const eMs = performance.now() - t
  const ePos = Object.fromEntries(out.children.map((v) => [v.id, { x: v.x + v.width / 2, y: v.y + v.height / 2 }]))
  console.log(`${n} nodes ${edges.length} edges | dagre ${dMs.toFixed(0)} ms, ${crossings(dPos, edges)} crossings | elk ${eMs.toFixed(0)} ms, ${crossings(ePos, edges)} crossings`)
}
