// Graph and tree algorithms as step traces, like sort.ts: the algorithm really runs and each
// action is recorded. Edge order in the scene decides the order neighbours are tried, so a run
// is always the same for the same scene.

export type GraphAlgorithm = 'bfs' | 'dfs' | 'dijkstra' | 'preorder' | 'inorder' | 'postorder'
export const GRAPH_ALGORITHMS: readonly GraphAlgorithm[] = ['bfs', 'dfs', 'dijkstra', 'preorder', 'inorder', 'postorder']
export const TREE_ALGORITHMS: readonly GraphAlgorithm[] = ['preorder', 'inorder', 'postorder']

export interface GNode {
  id: string
  label: string
  x: number
  y: number
}
export interface GEdge {
  from: string
  to: string
  weight?: number
  side?: 'left' | 'right'
}
export interface GraphSpec {
  nodes: readonly GNode[]
  edges: readonly GEdge[]
  directed?: boolean
  start: string
}

export interface GraphStep {
  current?: string
  /** Nodes whose turn has come (queue, stack, or the candidates now being weighed). */
  frontier: readonly string[]
  /** Nodes already visited, in order (for trees: the output order so far). */
  visited: readonly string[]
  edge?: readonly [string, string]
  /** Shortest distances found so far (Dijkstra); null = not reached yet. */
  dist?: Readonly<Record<string, number | null>>
  stack: readonly string[]
  line: number
  note: string
  /** The node that the next step will pick, when there is a real choice. For predictions. */
  predict?: string
}

export const GRAPH_NAMES: Record<GraphAlgorithm, string> = {
  bfs: 'Breadth-first search',
  dfs: 'Depth-first search',
  dijkstra: "Dijkstra's shortest paths",
  preorder: 'Pre-order traversal',
  inorder: 'In-order traversal',
  postorder: 'Post-order traversal',
}

export const GRAPH_PSEUDOCODE: Record<GraphAlgorithm, readonly string[]> = {
  bfs: [
    'queue = [start]; mark start',
    'while queue is not empty:',
    '  node = take the front of the queue',
    '  for each neighbour of node:',
    '    if not marked: mark it, add it to the back',
  ],
  dfs: [
    'dfs(node):',
    '  mark node',
    '  for each neighbour of node:',
    '    if not marked: dfs(neighbour)',
  ],
  dijkstra: [
    'dist[start] = 0; all others = infinity',
    'while unvisited nodes can be reached:',
    '  node = unvisited node with the smallest dist',
    '  for each edge node -> next with weight w:',
    '    if dist[node] + w < dist[next]: dist[next] = dist[node] + w',
  ],
  preorder: ['visit(node):', '  if node is empty: return', '  output node', '  visit(left); visit(right)'],
  inorder: ['visit(node):', '  if node is empty: return', '  visit(left)', '  output node', '  visit(right)'],
  postorder: ['visit(node):', '  if node is empty: return', '  visit(left); visit(right)', '  output node'],
}

function neighbours(spec: GraphSpec, id: string): { to: string; weight?: number }[] {
  const out: { to: string; weight?: number }[] = []
  for (const e of spec.edges) {
    if (e.from === id) out.push({ to: e.to, weight: e.weight })
    else if (!spec.directed && e.to === id) out.push({ to: e.from, weight: e.weight })
  }
  return out
}

const label = (spec: GraphSpec, id: string) => spec.nodes.find((n) => n.id === id)?.label ?? id

export function traceGraph(algorithm: GraphAlgorithm, spec: GraphSpec): GraphStep[] {
  const steps: GraphStep[] = []
  const L = (id: string) => label(spec, id)
  const add = (s: Omit<GraphStep, 'stack'> & { stack?: readonly string[] }) => steps.push({ stack: [], ...s })

  if (algorithm === 'bfs') {
    const marked = new Set([spec.start])
    const queue = [spec.start]
    const visited: string[] = []
    add({ frontier: [...queue], visited: [], line: 0, note: `Start at ${L(spec.start)}: put it in the queue.` })
    while (queue.length) {
      const node = queue.shift()!
      visited.push(node)
      add({ current: node, frontier: [...queue], visited: [...visited], line: 2, note: `Take ${L(node)} from the front of the queue and visit it.` })
      for (const { to } of neighbours(spec, node)) {
        if (marked.has(to)) {
          add({ current: node, edge: [node, to], frontier: [...queue], visited: [...visited], line: 4, note: `${L(to)} is already marked: skip it.` })
        } else {
          marked.add(to)
          queue.push(to)
          add({ current: node, edge: [node, to], frontier: [...queue], visited: [...visited], line: 4, note: `${L(to)} is new: mark it and add it to the back of the queue.` })
        }
      }
    }
    add({ frontier: [], visited: [...visited], line: 1, note: 'The queue is empty: every reachable node has been visited.' })
  } else if (algorithm === 'dfs') {
    const marked = new Set<string>()
    const visited: string[] = []
    const stack: string[] = []
    const dfs = (node: string) => {
      marked.add(node)
      visited.push(node)
      stack.push(`dfs(${L(node)})`)
      const candidates = neighbours(spec, node).map((n) => n.to).filter((t) => !marked.has(t))
      add({ current: node, frontier: candidates, visited: [...visited], stack: [...stack], line: 1, note: `Visit and mark ${L(node)}.` })
      for (const { to } of neighbours(spec, node)) {
        if (marked.has(to)) {
          add({ current: node, edge: [node, to], frontier: [], visited: [...visited], stack: [...stack], line: 3, note: `${L(to)} is already marked: skip it.` })
        } else {
          add({ current: node, edge: [node, to], frontier: [to], visited: [...visited], stack: [...stack], line: 3, note: `${L(to)} is new: go deeper into it.` })
          dfs(to)
          add({ current: node, frontier: [], visited: [...visited], stack: [...stack], line: 2, note: `Back at ${L(node)}: try its next neighbour.` })
        }
      }
      stack.pop()
    }
    dfs(spec.start)
    add({ frontier: [], visited: [...visited], line: 0, note: 'Every reachable node has been visited.' })
  } else if (algorithm === 'dijkstra') {
    const dist: Record<string, number | null> = Object.fromEntries(spec.nodes.map((n) => [n.id, null]))
    dist[spec.start] = 0
    const done = new Set<string>()
    const visited: string[] = []
    const waiting = () => spec.nodes.filter((n) => dist[n.id] !== null && !done.has(n.id)).sort((a, b) => dist[a.id]! - dist[b.id]!).map((n) => n.id)
    add({ frontier: [spec.start], visited: [], dist: { ...dist }, line: 0, note: `Distance to ${L(spec.start)} is 0; every other node is not reached yet.` })
    for (;;) {
      const next = waiting()
      if (next.length === 0) break
      const node = next[0]
      done.add(node)
      visited.push(node)
      add({ current: node, frontier: waiting(), visited: [...visited], dist: { ...dist }, line: 2, note: `Pick ${L(node)}: the closest node not finished yet (distance ${dist[node]}).` })
      for (const { to, weight = 1 } of neighbours(spec, node)) {
        if (done.has(to)) continue
        const through = dist[node]! + weight
        const old = dist[to]
        if (old === null || through < old) {
          dist[to] = through
          add({ current: node, edge: [node, to], frontier: waiting(), visited: [...visited], dist: { ...dist }, line: 4, note: `Through ${L(node)}, ${L(to)} costs ${dist[node]} + ${weight} = ${through}${old === null ? '' : `, better than ${old}`}: update it.` })
        } else {
          add({ current: node, edge: [node, to], frontier: waiting(), visited: [...visited], dist: { ...dist }, line: 4, note: `Through ${L(node)}, ${L(to)} would cost ${through}, not better than ${old}: keep ${old}.` })
        }
      }
    }
    add({ frontier: [], visited: [...visited], dist: { ...dist }, line: 1, note: 'No node left to reach: these are the shortest distances.' })
  } else {
    const kids = (id: string) => {
      const es = spec.edges.filter((e) => e.from === id)
      return { left: es.find((e) => e.side === 'left')?.to, right: es.find((e) => e.side === 'right')?.to }
    }
    const out: string[] = []
    const stack: string[] = []
    const visit = (id: string | undefined, parent?: string) => {
      stack.push(id ? `visit(${L(id)})` : `visit(empty)`)
      if (!id) {
        add({ current: parent, frontier: [], visited: [...out], stack: [...stack], line: 1, note: 'Nothing here: go back.' })
        stack.pop()
        return
      }
      const { left, right } = kids(id)
      const emit = (line: number) => {
        out.push(id)
        add({ current: id, frontier: [], visited: [...out], stack: [...stack], line, note: `Output ${L(id)}.` })
      }
      add({ current: id, frontier: [], visited: [...out], stack: [...stack], line: 0, note: `Arrive at ${L(id)}.` })
      if (algorithm === 'preorder') emit(2)
      visit(left, id)
      if (algorithm === 'inorder') emit(3)
      visit(right, id)
      if (algorithm === 'postorder') emit(3)
      stack.pop()
    }
    add({ frontier: [], visited: [], line: 0, note: `Start at the root, ${L(spec.start)}.` })
    visit(spec.start)
    add({ frontier: [], visited: [...out], line: 0, note: `Done. The output order is ${out.map(L).join(', ')}.` })
  }

  // A prediction is only worth asking where there is a real choice of what comes next.
  steps.forEach((s, i) => {
    const next = steps[i + 1]
    if (!next || !['bfs', 'dfs', 'dijkstra'].includes(algorithm)) return
    const picked = algorithm === 'dfs' ? (next.current !== s.current && next.visited.length > s.visited.length ? next.current : undefined) : next.line === 2 && s.current !== next.current ? next.current : undefined
    const options = algorithm === 'dfs' ? s.frontier : s.frontier
    if (picked && options.length >= 2 && options.includes(picked)) s.predict = picked
  })
  return steps
}

/** Reference shortest distances (Bellman-Ford) for tests. */
export function referenceDistances(spec: GraphSpec): Record<string, number | null> {
  const d: Record<string, number | null> = Object.fromEntries(spec.nodes.map((n) => [n.id, null]))
  d[spec.start] = 0
  for (let k = 0; k < spec.nodes.length; k++) {
    for (const e of spec.edges) {
      for (const [a, b] of spec.directed ? [[e.from, e.to]] : [[e.from, e.to], [e.to, e.from]]) {
        if (d[a] !== null && (d[b] === null || d[a]! + (e.weight ?? 1) < d[b]!)) d[b] = d[a]! + (e.weight ?? 1)
      }
    }
  }
  return d
}
