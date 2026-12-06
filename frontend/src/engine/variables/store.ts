// The Variable Engine: the single owner of every value in a scene.
//   inputs   - the learner changes them (set); rules: range, step, whole numbers, when allowed
//   outputs  - the simulation writes them (writeOutputs)
//   derived  - formulas over other variables, recomputed whenever anything changes
// Nothing here knows about React or the DOM; the UI subscribes and reads.
import { dependencies, evaluate, parse, type Node, type Value } from '../expr/expr'
import { roleOf } from '../validate/validate'
import type { Variable } from '../schema/types.generated'

export type { Value }

export type SetResult =
  | { ok: true; value: Value }
  | { ok: false; reason: 'unknown' | 'not-input' | 'locked' | 'invalid'; message: string }

export interface StoreSnapshot {
  values: Record<string, Value>
  historyLengths: Record<string, number>
}

export type HistoryPoint = readonly [seconds: number, value: Value]

type Listener = () => void

export class VariableStore {
  readonly defs = new Map<string, Variable>()
  private values = new Map<string, Value>()
  private formulas: { id: string; tree: Node }[] = [] // in an order where dependencies come first
  private listeners = new Map<string, Set<Listener>>()
  private anyListeners = new Set<Listener>()
  private histories = new Map<string, HistoryPoint[]>()
  private _version = 0

  constructor(defs: readonly Variable[]) {
    for (const d of defs) this.defs.set(d.id, d)
    this.formulas = orderFormulas(defs)
    for (const d of defs) if (d.history) this.histories.set(d.id, [])
    this.reset()
  }

  /** Counts every batch of changes; lets one subscription cover the whole store. */
  get version(): number {
    return this._version
  }

  get(id: string): Value {
    return this.values.get(id) ?? null
  }

  history(id: string): readonly HistoryPoint[] {
    return this.histories.get(id) ?? []
  }

  /** The learner changes an input. `paused` says whether the simulation is paused right now. */
  set(id: string, raw: unknown, ctx: { paused: boolean }): SetResult {
    const def = this.defs.get(id)
    if (!def) return { ok: false, reason: 'unknown', message: `No variable "${id}".` }
    if (roleOf(def) !== 'input') {
      return { ok: false, reason: 'not-input', message: `"${id}" is calculated, not an input.` }
    }
    const mutable = def.mutable ?? 'always'
    if (mutable === 'reset' || (mutable === 'paused' && !ctx.paused)) {
      return {
        ok: false,
        reason: 'locked',
        message: mutable === 'reset' ? `"${id}" changes only with a reset.` : `Pause first to change "${id}".`,
      }
    }
    const value = normalize(def, raw)
    if (value === null) {
      return { ok: false, reason: 'invalid', message: `"${String(raw)}" is not a valid value for "${id}".` }
    }
    this.apply({ [id]: value })
    return { ok: true, value }
  }

  /** The simulation writes its results. Unknown or non-output ids are ignored. */
  writeOutputs(values: Record<string, Value>): void {
    const accepted: Record<string, Value> = {}
    for (const [id, v] of Object.entries(values)) {
      const def = this.defs.get(id)
      if (def && roleOf(def) === 'output') accepted[id] = v
    }
    this.apply(accepted)
  }

  /** Set inputs directly, ignoring "mutable" (used for scenarios and reset). */
  setInputs(values: Record<string, number | boolean>): void {
    const accepted: Record<string, Value> = {}
    for (const [id, v] of Object.entries(values)) {
      const def = this.defs.get(id)
      const n = def ? normalize(def, v) : null
      if (def && roleOf(def) === 'input' && n !== null) accepted[id] = n
    }
    this.apply(accepted)
  }

  /** Back to the starting values; clears history. */
  reset(): void {
    const next: Record<string, Value> = {}
    for (const d of this.defs.values()) if (roleOf(d) !== 'derived') next[d.id] = d.initialValue
    for (const h of this.histories.values()) h.length = 0
    this.apply(next, true)
  }

  /** Append the current value of every variable that keeps history. */
  recordHistory(seconds: number): void {
    for (const [id, h] of this.histories) h.push([seconds, this.get(id)])
  }

  snapshot(): StoreSnapshot {
    const historyLengths: Record<string, number> = {}
    for (const [id, h] of this.histories) historyLengths[id] = h.length
    return { values: Object.fromEntries(this.values), historyLengths }
  }

  /** History only ever grows, so going back means cutting it to the length it had. */
  restore(s: StoreSnapshot): void {
    for (const [id, h] of this.histories) h.length = Math.min(h.length, s.historyLengths[id] ?? 0)
    const inputs: Record<string, Value> = {}
    for (const [id, v] of Object.entries(s.values)) {
      const def = this.defs.get(id)
      if (def && roleOf(def) !== 'derived') inputs[id] = v
    }
    this.apply(inputs, true)
  }

  subscribe(id: string, fn: Listener): () => void {
    const set = this.listeners.get(id) ?? new Set()
    set.add(fn)
    this.listeners.set(id, set)
    return () => set.delete(fn)
  }

  subscribeAll(fn: Listener): () => void {
    this.anyListeners.add(fn)
    return () => this.anyListeners.delete(fn)
  }

  // Apply changes, recompute formulas, then tell listeners once, after everything is consistent.
  private apply(changes: Record<string, Value>, force = false): void {
    const changed = new Set<string>()
    for (const [id, v] of Object.entries(changes)) {
      if (this.values.get(id) !== v || force) changed.add(id)
      this.values.set(id, v)
    }
    for (const { id, tree } of this.formulas) {
      const v = evaluate(tree, (n) => this.values.get(n))
      if (this.values.get(id) !== v || force) changed.add(id)
      this.values.set(id, v)
    }
    if (changed.size === 0) return
    this._version++
    const toCall = new Set<Listener>()
    for (const id of changed) this.listeners.get(id)?.forEach((l) => toCall.add(l))
    this.anyListeners.forEach((l) => toCall.add(l))
    toCall.forEach((l) => l())
  }
}

/** Make a raw value fit the variable: right type, inside its range, on its step. */
export function normalize(def: Variable, raw: unknown): Value {
  if (def.type === 'boolean') return typeof raw === 'boolean' ? raw : null
  const n = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : raw
  if (typeof n !== 'number' || !Number.isFinite(n)) return null
  const { min, max, step } = def.constraints ?? {}
  let v = n
  if (step !== undefined) {
    const base = min ?? 0
    v = base + Math.round((v - base) / step) * step
    v = Number(v.toFixed(10)) // 0.1 + 0.2 style noise
  }
  if (def.type === 'integer') v = Math.round(v)
  if (min !== undefined) v = Math.max(v, min)
  if (max !== undefined) v = Math.min(v, max)
  return v
}

function orderFormulas(defs: readonly Variable[]): { id: string; tree: Node }[] {
  const derived = new Map<string, Node>()
  for (const d of defs) if (roleOf(d) === 'derived' && d.expression) derived.set(d.id, parse(d.expression))
  const order: { id: string; tree: Node }[] = []
  const state = new Map<string, 'visiting' | 'done'>()
  const visit = (id: string) => {
    if (state.get(id) === 'done') return
    if (state.get(id) === 'visiting') throw new Error(`Formulas depend on each other in a loop at "${id}".`)
    state.set(id, 'visiting')
    const tree = derived.get(id)!
    dependencies(tree).forEach((d) => derived.has(d) && visit(d))
    state.set(id, 'done')
    order.push({ id, tree })
  }
  derived.forEach((_, id) => visit(id))
  return order
}
