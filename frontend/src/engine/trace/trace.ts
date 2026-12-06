// A trace model turns an algorithm into frames. A frame is everything a panel may show at one
// moment: the array with its roles, the graph with its roles, named lists (queue, call stack...),
// a pseudocode line, a sentence and the running counters. Panels read frames; they never run
// the algorithm. The player steps through the frames, forward and back, and writes the counters
// into the scene's variable store so cards and gauges can show them like any other number.
import { ALGORITHMS, NAMES, PSEUDOCODE, recursionTree, trace as traceSort, type Algorithm, type Step } from '../algorithms/sort'
import { GRAPH_NAMES, GRAPH_PSEUDOCODE, traceGraph, TREE_ALGORITHMS, type GraphAlgorithm, type GraphSpec, type GraphStep } from '../algorithms/graph'
import type { Scene } from '../schema/types.generated'
import type { VariableStore } from '../variables/store'

export type ArrayRole = 'compare' | 'moved' | 'done' | 'pivot'
export type NodeRole = 'current' | 'visited' | 'frontier'

export interface ListItem {
  text: string
  depth?: number
  active?: boolean
}

export interface Prediction {
  question: string
  options: { id: string; label: string }[]
  answer: string
  reveal: string
}

export interface Frame {
  note: string
  line: number
  array?: { values: readonly number[]; roles: Readonly<Record<number, ArrayRole>>; range?: readonly [number, number] }
  graph?: { roles: Readonly<Record<string, NodeRole>>; edge?: readonly [string, string]; dist?: Readonly<Record<string, number | null>> }
  lists: Readonly<Record<string, readonly ListItem[]>>
  counters: Readonly<Record<string, number>>
  predict?: Prediction
}

export interface TraceModel {
  kind: 'sort' | 'graph'
  algorithm: string
  name: string
  code: readonly string[]
  /** Which named lists this algorithm fills (so a panel for another one stays hidden). */
  lists: readonly string[]
  frames: readonly Frame[]
}

type TraceSpec = NonNullable<Scene['trace']>
type GraphPanel = NonNullable<NonNullable<Scene['overlays']>['graphs']>[number]

const SORT_SET = new Set<string>(ALGORITHMS)

/** The lists each algorithm fills. Also used by the checker. */
export function listsFor(algorithm: string): string[] {
  if (['merge', 'quick'].includes(algorithm)) return ['calls', 'tree']
  if (SORT_SET.has(algorithm)) return []
  if (algorithm === 'bfs') return ['queue', 'visited']
  if (algorithm === 'dijkstra') return ['waiting', 'visited']
  return ['calls', 'visited'] // dfs and the tree walks
}

export function isSortAlgorithm(a: string): a is Algorithm {
  return SORT_SET.has(a)
}
export function isGraphAlgorithm(a: string): a is GraphAlgorithm {
  return !SORT_SET.has(a)
}

function sortFrames(steps: Step[]): Frame[] {
  return steps.map((s, i) => {
    const roles: Record<number, ArrayRole> = {}
    s.done.forEach((p) => (roles[p] = 'done'))
    if (s.pivot !== undefined) roles[s.pivot] = 'pivot'
    s.compare?.forEach((p) => (roles[p] = 'compare'))
    s.moved?.forEach((p) => (roles[p] = 'moved'))
    const tree = recursionTree(steps, i)
    const lists: Record<string, ListItem[]> = {}
    if (s.stack.length || tree.nodes.length) {
      lists.calls = [...s.stack].reverse().map((c, k) => ({ text: c, active: k === 0 }))
      lists.tree = tree.nodes.map((n) => ({ text: n.label, depth: n.depth, active: n.path === tree.active }))
    }
    let predict: Prediction | undefined
    if (s.compare && s.willMove !== undefined) {
      const [a, b] = s.compare
      predict = {
        question: `Will ${s.array[a]} (position ${a}) and ${s.array[b]} (position ${b}) cause a change in the list?`,
        options: [{ id: 'yes', label: 'Yes, something moves' }, { id: 'no', label: 'No, it stays' }],
        answer: s.willMove ? 'yes' : 'no',
        reveal: s.willMove ? 'Something does move after this comparison.' : 'Nothing moves after this comparison.',
      }
    }
    return {
      note: s.note,
      line: s.line,
      array: { values: s.array, roles, range: s.range },
      lists,
      counters: { comparisons: s.comparisons, moves: s.moves },
      predict,
    }
  })
}

function graphFrames(algorithm: GraphAlgorithm, spec: GraphSpec, steps: GraphStep[]): Frame[] {
  const label = (id: string) => spec.nodes.find((n) => n.id === id)?.label ?? id
  const isTree = TREE_ALGORITHMS.includes(algorithm)
  return steps.map((s) => {
    const roles: Record<string, NodeRole> = {}
    s.frontier.forEach((id) => (roles[id] = 'frontier'))
    s.visited.forEach((id) => (roles[id] = 'visited'))
    if (s.current) roles[s.current] = 'current'
    const lists: Record<string, ListItem[]> = {
      visited: s.visited.map((id) => ({ text: label(id) })),
    }
    if (algorithm === 'bfs') lists.queue = s.frontier.map((id) => ({ text: label(id) }))
    if (algorithm === 'dijkstra') lists.waiting = s.frontier.map((id) => ({ text: `${label(id)} (${s.dist?.[id] ?? '∞'})` }))
    if (s.stack.length) lists.calls = [...s.stack].reverse().map((c, k) => ({ text: c, active: k === 0 }))
    const predict: Prediction | undefined = s.predict
      ? {
          question: 'Which node will the algorithm pick next?',
          options: s.frontier.map((id) => ({ id, label: label(id) })),
          answer: s.predict,
          reveal: `It picks ${label(s.predict)}.`,
        }
      : undefined
    return {
      note: s.note,
      line: s.line,
      graph: { roles, edge: s.edge, dist: s.dist },
      lists,
      counters: { visited: s.visited.length },
      predict: isTree ? undefined : predict,
    }
  })
}

/** Run the model described by `scene.trace`, or null when the scene has none (or it cannot run). */
export function buildTrace(spec: TraceSpec, scene: Scene): TraceModel | null {
  if (spec.kind === 'sort' && isSortAlgorithm(spec.algorithm) && spec.values) {
    return { kind: 'sort', algorithm: spec.algorithm, name: NAMES[spec.algorithm], code: PSEUDOCODE[spec.algorithm], lists: listsFor(spec.algorithm), frames: sortFrames(traceSort(spec.algorithm, spec.values)) }
  }
  if (spec.kind === 'graph' && isGraphAlgorithm(spec.algorithm) && spec.graph) {
    const g: GraphPanel | undefined = scene.overlays?.graphs?.find((x) => x.id === spec.graph)
    if (!g) return null
    const gs: GraphSpec = { nodes: g.nodes, edges: g.edges, directed: g.directed ?? false, start: g.start }
    return { kind: 'graph', algorithm: spec.algorithm, name: GRAPH_NAMES[spec.algorithm], code: GRAPH_PSEUDOCODE[spec.algorithm], lists: listsFor(spec.algorithm), frames: graphFrames(spec.algorithm, gs, traceGraph(spec.algorithm, gs)) }
  }
  return null
}

export interface TraceState {
  index: number
  total: number
  running: boolean
  speed: number
  predicting: boolean
  asking: boolean
  guess: string | undefined
  score: { right: number; total: number }
  atStart: boolean
  atEnd: boolean
  frame: Frame
  model: TraceModel
  spec: TraceSpec
}

const STEP_SECONDS = 0.65

/** Steps through a trace model; the clock is driven by `tick`, like the simulation runner. */
export class TracePlayer {
  readonly scene: Scene
  private spec: TraceSpec
  private model: TraceModel
  private index = 0
  private running = false
  private speed = 1
  private predicting = false
  private answers: Record<number, string> = {}
  private owed = 0
  private state!: TraceState
  private listeners = new Set<() => void>()
  readonly store: VariableStore

  constructor(scene: Scene, store: VariableStore) {
    if (!scene.trace) throw new Error('This scene has no trace model.')
    const model = buildTrace(scene.trace, scene)
    if (!model) throw new Error('The trace model cannot run: check its algorithm, list and graph.')
    this.scene = scene
    this.store = store
    this.spec = scene.trace
    this.model = model
    this.refresh()
  }

  getState(): TraceState {
    return this.state
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  // ---- controls -----------------------------------------------------------------------------
  next(): void {
    if (this.state.asking) return
    this.goTo(this.index + 1)
  }
  back(): void {
    this.running = false
    this.goTo(this.index - 1)
  }
  goTo(i: number): void {
    this.index = Math.min(Math.max(i, 0), this.model.frames.length - 1)
    this.refresh()
  }
  start(): void {
    this.running = true
    this.refresh()
  }
  pause(): void {
    this.running = false
    this.owed = 0
    this.refresh()
  }
  reset(): void {
    this.index = 0
    this.running = false
    this.answers = {}
    this.owed = 0
    this.refresh()
  }
  setSpeed(speed: number): void {
    this.speed = speed
    this.refresh()
  }
  setPredicting(on: boolean): void {
    this.predicting = on
    this.running = false
    this.refresh()
  }
  answer(optionId: string): void {
    this.answers[this.index] = optionId
    this.refresh()
  }

  /** Called with the real seconds since the last call; moves on by itself while running. */
  tick(realSeconds: number): void {
    if (!this.state.running) return
    this.owed += realSeconds * this.speed
    if (this.owed < STEP_SECONDS) return
    this.owed = 0
    if (this.state.atEnd || this.state.asking) {
      this.running = false
      this.refresh()
      return
    }
    this.goTo(this.index + 1)
  }

  /** Change the algorithm or the list. Starts again from the first frame. */
  reconfigure(change: { algorithm?: string; values?: number[] }): boolean {
    const spec = { ...this.spec, ...(change.algorithm ? { algorithm: change.algorithm as TraceSpec['algorithm'] } : {}), ...(change.values ? { values: change.values } : {}) }
    const model = buildTrace(spec, this.scene)
    if (!model) return false
    this.spec = spec
    this.model = model
    this.reset()
    return true
  }

  // ---- state --------------------------------------------------------------------------------
  private refresh(): void {
    const frames = this.model.frames
    const frame = frames[this.index]
    const asking = this.predicting && frame.predict !== undefined && this.answers[this.index] === undefined
    const answered = Object.entries(this.answers).filter(([i]) => frames[Number(i)]?.predict)
    this.state = {
      index: this.index,
      total: frames.length,
      running: this.running && this.index < frames.length - 1 && !asking,
      speed: this.speed,
      predicting: this.predicting,
      asking,
      guess: this.answers[this.index],
      score: { right: answered.filter(([i, a]) => frames[Number(i)].predict!.answer === a).length, total: answered.length },
      atStart: this.index === 0,
      atEnd: this.index === frames.length - 1,
      frame,
      model: this.model,
      spec: this.spec,
    }
    const out = this.scene.trace?.outputs
    if (out) {
      const values: Record<string, number> = {}
      for (const [channel, id] of Object.entries(out)) if (id && frame.counters[channel] !== undefined) values[id] = frame.counters[channel]
      this.store.writeOutputs(values)
    }
    this.listeners.forEach((fn) => fn())
  }
}
