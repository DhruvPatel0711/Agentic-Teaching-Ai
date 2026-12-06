import { GRAPH_ALGORITHMS, GRAPH_PSEUDOCODE, referenceDistances, traceGraph, type GraphSpec } from './graph'

const node = (id: string, x = 0, y = 0) => ({ id, label: id, x, y })
const SPEC: GraphSpec = {
  nodes: ['A', 'B', 'C', 'D', 'E', 'F'].map((id, i) => node(id, i, i)),
  edges: [
    { from: 'A', to: 'B', weight: 4 }, { from: 'A', to: 'C', weight: 1 }, { from: 'C', to: 'B', weight: 2 },
    { from: 'B', to: 'D', weight: 5 }, { from: 'C', to: 'D', weight: 8 }, { from: 'D', to: 'E', weight: 3 },
  ],
  start: 'A',
}
const TREE: GraphSpec = {
  nodes: ['F', 'B', 'G', 'A', 'D', 'I', 'C', 'E', 'H'].map((id, i) => node(id, i, i)),
  edges: [
    { from: 'F', to: 'B', side: 'left' }, { from: 'F', to: 'G', side: 'right' },
    { from: 'B', to: 'A', side: 'left' }, { from: 'B', to: 'D', side: 'right' },
    { from: 'D', to: 'C', side: 'left' }, { from: 'D', to: 'E', side: 'right' },
    { from: 'G', to: 'I', side: 'right' }, { from: 'I', to: 'H', side: 'left' },
  ],
  directed: true,
  start: 'F',
}
const last = <T,>(a: T[]) => a[a.length - 1]

test('breadth-first search visits level by level, trying edges in order', () => {
  expect(last(traceGraph('bfs', SPEC)).visited).toEqual(['A', 'B', 'C', 'D', 'E'])
})

test('depth-first search goes deep first and backtracks', () => {
  const steps = traceGraph('dfs', SPEC)
  expect(last(steps).visited).toEqual(['A', 'B', 'C', 'D', 'E'])
  expect(Math.max(...steps.map((s) => s.stack.length))).toBeGreaterThan(2)
  expect(last(steps).stack).toEqual([])
})

test('unreachable nodes are never visited', () => {
  expect(last(traceGraph('bfs', SPEC)).visited).not.toContain('F')
  expect(last(traceGraph('dijkstra', SPEC)).dist!.F).toBeNull()
})

test("Dijkstra's distances match Bellman-Ford on the sample and on 20 seeded random graphs", () => {
  expect(last(traceGraph('dijkstra', SPEC)).dist).toEqual(referenceDistances(SPEC))
  for (let seed = 1; seed <= 20; seed++) {
    let t = seed * 7919
    const rnd = () => ((t = (t * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)
    const n = 4 + (seed % 6)
    const nodes = Array.from({ length: n }, (_, i) => node(`N${i}`))
    const edges = Array.from({ length: n * 2 }, () => ({ from: `N${Math.floor(rnd() * n)}`, to: `N${Math.floor(rnd() * n)}`, weight: 1 + Math.floor(rnd() * 9) })).filter((e) => e.from !== e.to)
    const spec: GraphSpec = { nodes, edges, start: 'N0', directed: seed % 2 === 0 }
    expect(last(traceGraph('dijkstra', spec)).dist).toEqual(referenceDistances(spec))
  }
})

test('tree traversals give the textbook orders', () => {
  expect(last(traceGraph('preorder', TREE)).visited).toEqual(['F', 'B', 'A', 'D', 'C', 'E', 'G', 'I', 'H'])
  expect(last(traceGraph('inorder', TREE)).visited).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'])
  expect(last(traceGraph('postorder', TREE)).visited).toEqual(['A', 'C', 'E', 'D', 'B', 'H', 'I', 'G', 'F'])
})

test.each(GRAPH_ALGORITHMS)('%s is deterministic and every step points at an existing line and node', (algorithm) => {
  const spec = ['preorder', 'inorder', 'postorder'].includes(algorithm) ? TREE : SPEC
  const a = traceGraph(algorithm, spec)
  expect(a).toEqual(traceGraph(algorithm, spec))
  const ids = new Set(spec.nodes.map((n) => n.id))
  for (const s of a) {
    expect(s.line).toBeLessThan(GRAPH_PSEUDOCODE[algorithm].length)
    for (const id of [...(s.current ? [s.current] : []), ...s.frontier, ...s.visited, ...(s.edge ?? [])]) expect(ids.has(id)).toBe(true)
  }
})

test('predictions are only offered where there is a real choice, and the answer is one of the options', () => {
  for (const algorithm of ['bfs', 'dfs', 'dijkstra'] as const) {
    const steps = traceGraph(algorithm, SPEC)
    steps.forEach((s, i) => {
      if (s.predict) {
        expect(s.frontier.length).toBeGreaterThanOrEqual(2)
        expect(s.frontier).toContain(s.predict)
        expect(steps[i + 1].current).toBe(s.predict)
      }
    })
  }
  expect(traceGraph('dijkstra', SPEC).some((s) => s.predict)).toBe(true)
})
