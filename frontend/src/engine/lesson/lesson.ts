// A lesson is a list of steps. What the learner sees at step N is worked out from steps 0..N,
// never stored, so going back always shows exactly what was shown before.
//   show / hide      cumulative: stays until changed
//   set              cumulative: the value holds from that step on
//   highlight, flow  only for the step they are in
import type { Scene } from '../schema/types.generated'
import { VariableStore } from '../variables/store'

export type Effect = 'outline' | 'spotlight'

export interface LessonState {
  index: number
  total: number
  title?: string
  narration: string
  visible: ReadonlySet<string> // elements and panels the steps have revealed (not yet connectors)
  highlight: { ids: ReadonlySet<string>; effect: Effect } | null
  values: Readonly<Record<string, number | boolean>>
  flows: readonly { connector: string; count: number }[] // to play when the step is entered
  /** Small cards pinned to elements during this step. */
  notes: readonly Note[]
  kind?: StepKind
  callout?: { tone: 'idea' | 'tip' | 'warning'; text: string }
  camera?: Step['camera']
  /** What this step changed, in words: things that appeared and numbers that moved. */
  changes: readonly string[]
  /** How long the step stays up in guided mode when nothing is spoken; undefined = from the narration. */
  seconds?: number
}

type Step = NonNullable<Scene['timeline']>['steps'][number]
export type StepKind = NonNullable<Step['kind']>
export interface Note {
  target: string
  title?: string
  lines: readonly string[]
  tone: string
}

/** A name a learner would recognise for an id: the element's label, a card's label, a panel's title. */
export function labelOf(scene: Scene, id: string): string {
  const o = scene.overlays ?? {}
  return (
    scene.elements.find((e) => e.id === id)?.label ??
    scene.zones?.find((z) => z.id === id)?.label ??
    [...(o.metricCards ?? []), ...(o.gauges ?? [])].find((m) => m.id === id)?.label ??
    [...(o.plots ?? []), ...(o.tables ?? []), ...(o.arrays ?? []), ...(o.graphs ?? []), ...(o.charts ?? []), ...(o.lists ?? []), ...(o.codes ?? []), ...(o.workCharts ?? [])].find((p) => p.id === id)?.title ??
    o.equations?.find((q) => q.id === id)?.label ??
    id
  )
}

function variableLabel(scene: Scene, id: string): string {
  const o = scene.overlays ?? {}
  return [...(o.metricCards ?? []), ...(o.gauges ?? [])].find((m) => m.variableRef === id)?.label ?? id
}

const shown = (v: number | boolean) => (typeof v === 'number' ? String(Number(v.toFixed(2))) : v ? 'on' : 'off')

/** Cues: while the narration is read aloud, an action with a `cue` waits until the voice reaches that phrase. */
export interface Cues {
  active: boolean
  reached: ReadonlySet<string>
}

const cueKey = (c: string) => c.trim().toLowerCase()
const ready = (cue: string | undefined, cues?: Cues) => !cue || !cues?.active || cues.reached.has(cueKey(cue))

export function lessonStateAt(scene: Scene, index: number, cues?: Cues): LessonState {
  const steps = scene.timeline?.steps ?? []
  const last = Math.min(Math.max(index, 0), steps.length - 1)
  const visible = new Set<string>()
  const values: Record<string, number | boolean> = {}
  let highlight: LessonState['highlight'] = null
  let flows: { connector: string; count: number }[] = []
  let notes: Note[] = []
  let before: { visible: Set<string>; values: Record<string, number | boolean> } = { visible: new Set(), values: {} }

  for (let i = 0; i <= last; i++) {
    const now = i === last
    if (now) {
      highlight = null
      flows = []
      notes = []
      before = { visible: new Set(visible), values: { ...values } }
    }
    for (const a of steps[i].actions) {
      if (a.type === 'show') a.targets.forEach((t) => visible.add(t))
      else if (a.type === 'hide') a.targets.forEach((t) => visible.delete(t))
      else if (a.type === 'set') values[a.variable] = a.value
      else if (now && a.type === 'highlight' && ready(a.cue, cues)) {
        highlight = { ids: new Set(a.targets), effect: a.effect ?? 'outline' }
      } else if (now && a.type === 'flow' && ready(a.cue, cues)) flows.push({ connector: a.connector, count: a.count ?? 1 })
      else if (now && a.type === 'note' && ready(a.cue, cues)) notes.push({ target: a.target, title: a.title, lines: a.lines ?? [], tone: a.tone ?? 'neutral' })
    }
  }
  const step = steps[last]
  const changes: string[] = []
  for (const id of visible) if (!before.visible.has(id)) changes.push(`${labelOf(scene, id)} appears`)
  for (const [id, v] of Object.entries(values)) {
    const was = before.values[id] ?? scene.variables.find((x) => x.id === id)?.initialValue
    if (was !== v) changes.push(`${variableLabel(scene, id)}: ${was === undefined ? '' : `${shown(was)} → `}${shown(v)}`)
  }
  return {
    index: last, total: steps.length, title: step?.title, narration: step?.narration ?? '', visible, highlight, values, flows,
    notes, kind: step?.kind, callout: step?.callout, camera: step?.camera, changes, seconds: step?.seconds,
  }
}

/**
 * Everything on screen at this step, by id: the revealed elements and panels, plus the things
 * that follow them (a connector once both ends are visible; labels and status chips with their
 * element). Returns null for a scene without a timeline, meaning "show everything".
 */
export function visibleIds(scene: Scene, state: LessonState | null): ReadonlySet<string> | null {
  if (!state || !scene.timeline) return null
  const ids = new Set(state.visible)
  for (const r of scene.relations ?? []) {
    if (state.visible.has(r.source) && state.visible.has(r.target)) ids.add(r.id)
  }
  for (const z of scene.zones ?? []) if (z.members.every((m) => state.visible.has(m))) ids.add(z.id)
  for (const l of scene.overlays?.labels ?? []) if (state.visible.has(l.target)) ids.add(l.id)
  for (const s of scene.overlays?.statuses ?? []) if (s.target && state.visible.has(s.target)) ids.add(s.id)
  return ids
}

export interface PlayerState extends LessonState {
  atStart: boolean
  atEnd: boolean
}

/** Walks through a lesson; keeps the variable store in step with the `set` actions. */
export class LessonPlayer {
  readonly store: VariableStore
  private index = 0
  private state: PlayerState
  private readonly settable: Record<string, number | boolean>
  private cuesOn = false
  private reached = new Set<string>()
  private manual: ReadonlySet<string> | null = null // set by the Tutor; cleared on the next move
  private listeners = new Set<() => void>()
  private flowListeners = new Set<(flows: LessonState['flows']) => void>()

  scene: Scene // replaced (not changed) when detour steps are added

  constructor(scene: Scene, store?: VariableStore) {
    this.scene = scene
    if (!scene.timeline) throw new Error('This scene has no lesson steps.')
    this.store = store ?? new VariableStore(scene.variables)
    // what a variable goes back to when no step has set it yet
    this.settable = {}
    for (const step of scene.timeline.steps) {
      for (const a of step.actions) {
        const def = a.type === 'set' ? this.store.defs.get(a.variable) : undefined
        if (def) this.settable[def.id] = def.initialValue
      }
    }
    this.state = this.compute()
    this.apply()
  }

  getState(): PlayerState {
    return this.state
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  /** Called with the packets to send whenever a step is entered. */
  onFlow(fn: (flows: LessonState['flows']) => void): () => void {
    this.flowListeners.add(fn)
    return () => this.flowListeners.delete(fn)
  }

  /**
   * Detour: extra steps right after the one the learner is on, so a question is answered inside
   * the lesson. The learner lands on the first new step; Next then continues the lesson.
   */
  insert(extra: NonNullable<Scene['timeline']>['steps']): void {
    const steps = this.scene.timeline?.steps
    if (!steps || extra.length === 0) return
    const taken = new Set(steps.map((s) => s.id))
    const fresh = extra.filter((s) => !taken.has(s.id))
    this.scene = { ...this.scene, timeline: { ...this.scene.timeline, steps: [...steps.slice(0, this.index + 1), ...fresh, ...steps.slice(this.index + 1)] } }
    this.state = { ...this.compute(), total: this.scene.timeline!.steps.length }
    this.goTo(this.index + 1)
  }

  next(): void {
    this.goTo(this.index + 1)
  }

  back(): void {
    this.goTo(this.index - 1)
  }

  replay(): void {
    this.goTo(this.index, true)
  }

  goTo(index: number, force = false): void {
    const target = Math.min(Math.max(index, 0), this.state.total - 1)
    if (target === this.index && !force) return
    this.index = target
    this.manual = null
    this.reached = new Set()
    this.state = this.compute()
    this.apply()
    this.listeners.forEach((fn) => fn())
    if (this.state.flows.length > 0) this.flowListeners.forEach((fn) => fn(this.state.flows))
  }

  /** Turn narration cues on (the voice is reading) or off (everything happens as the step starts). */
  setCues(on: boolean): void {
    if (this.cuesOn === on) return
    this.cuesOn = on
    this.state = this.compute()
    this.listeners.forEach((fn) => fn())
  }

  /** The voice has reached this phrase of the narration: do what was waiting for it. */
  reachCue(phrase: string): void {
    const key = cueKey(phrase)
    if (!this.cuesOn || this.reached.has(key)) return
    this.reached.add(key)
    const before = this.state.flows.length
    this.state = this.compute()
    this.listeners.forEach((fn) => fn())
    const fresh = this.state.flows.slice(before)
    if (fresh.length > 0) this.flowListeners.forEach((fn) => fn(fresh))
  }

  /** The voice is done (or failed): whatever still waits for a cue happens now. */
  finishCues(): void {
    const before = this.state.flows.length
    this.cuePhrases().forEach((c) => this.reached.add(cueKey(c)))
    this.state = this.compute()
    this.listeners.forEach((fn) => fn())
    const fresh = this.state.flows.slice(before)
    if (fresh.length > 0) this.flowListeners.forEach((fn) => fn(fresh))
  }

  /** Every cue phrase of the current step, with where it sits in the narration. */
  cuePhrases(): string[] {
    const step = this.scene.timeline?.steps[this.index]
    return [...new Set((step?.actions ?? []).flatMap((a) => (a.type === 'highlight' || a.type === 'flow' || a.type === 'note') && a.cue ? [a.cue] : []))]
  }

  /** Outline these elements (the ones already on screen) until the learner moves to another step. */
  point(ids: readonly string[]): void {
    const shown = visibleIds(this.scene, this.state)
    const ok = ids.filter((id) => shown?.has(id) ?? true)
    this.manual = ok.length > 0 ? new Set(ok) : null
    this.state = this.compute()
    this.listeners.forEach((fn) => fn())
  }

  private compute(): PlayerState {
    const s = lessonStateAt(this.scene, this.index, { active: this.cuesOn, reached: this.reached })
    if (this.manual) s.highlight = { ids: this.manual, effect: 'outline' }
    return { ...s, atStart: s.index === 0, atEnd: s.index === s.total - 1 }
  }

  private apply(): void {
    this.store.setInputs({ ...this.settable, ...this.state.values })
  }
}
