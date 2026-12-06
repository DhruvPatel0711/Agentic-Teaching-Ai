// The simulation runner: owns the clock and connects the queue model to the variable store.
//
//   inputs (store) --> model.step() --> outputs --> store --> formulas, charts, gauges
//
// Replay: every input the learner changes is logged with the step it happened at, and a
// snapshot of model and store is kept every few steps. Going back to any step restores the
// nearest snapshot and re-runs the logged inputs, which gives exactly the same result because
// the model is seeded. Going back never creates new log entries.
import type { Scene } from '../schema/types.generated'
import { VariableStore, type SetResult, type StoreSnapshot } from '../variables/store'
import { QueueModel, type QueueParams, type QueueSnapshot, type SimEvent } from './queue'

export interface RunnerState {
  running: boolean
  steps: number
  reached: number // furthest step this run has been to (the scrubber's end)
  seconds: number
  speed: number
  scenarioId: string | null
}

interface LoggedInput {
  step: number // applied just before this step runs
  id: string
  value: number | boolean
}
interface Checkpoint {
  step: number
  model: QueueSnapshot
  store: StoreSnapshot
}

const MAX_STEPS_PER_TICK = 50 // never freeze the page trying to catch up

export class SimulationRunner {
  readonly store: VariableStore
  private model: QueueModel
  private readonly stepSeconds: number
  private readonly sim: NonNullable<Scene['simulation']>
  private steps = 0
  private reached = 0
  private running = false
  private speed = 1
  private owed = 0 // real time (in simulated seconds) not yet simulated
  readonly scene: Scene
  private readonly checkpointEvery: number
  private log: LoggedInput[] = []
  private checkpoints: Checkpoint[] = []
  private baseline: Record<string, number | boolean> = {}
  private scenarioId: string | null = null
  private state: RunnerState
  private stateListeners = new Set<() => void>()
  private eventListeners = new Set<(events: SimEvent[]) => void>()

  constructor(scene: Scene, checkpointEvery = 50, store?: VariableStore) {
    this.scene = scene
    this.checkpointEvery = checkpointEvery
    if (!scene.simulation) throw new Error('This scene has no simulation.')
    this.sim = scene.simulation
    this.stepSeconds = this.sim.stepSeconds ?? 0.1
    this.store = store ?? new VariableStore(scene.variables)
    this.model = new QueueModel(this.sim.seed ?? 1, this.stepSeconds)
    this.state = this.makeState()
    this.checkpoint()
  }

  // ---- reading -----------------------------------------------------------------------------

  getState(): RunnerState {
    return this.state
  }

  subscribe(fn: () => void): () => void {
    this.stateListeners.add(fn)
    return () => this.stateListeners.delete(fn)
  }

  /** Simulation events (arrivals, departures...) as they happen, for animation. */
  onEvents(fn: (events: SimEvent[]) => void): () => void {
    this.eventListeners.add(fn)
    return () => this.eventListeners.delete(fn)
  }

  get seconds(): number {
    return this.steps * this.stepSeconds
  }

  // ---- controls ----------------------------------------------------------------------------

  start(): void {
    this.running = true
    this.changed()
  }

  pause(): void {
    this.running = false
    this.owed = 0
    this.changed()
  }

  /** One step forward; pauses first. */
  step(): void {
    this.running = false
    this.stepOnce(true)
    this.changed()
  }

  setSpeed(speed: number): void {
    this.speed = Math.min(Math.max(speed, 0.1), 20)
    this.changed()
  }

  /** Called by the page's animation loop with the real time since the last call. */
  tick(realSeconds: number): void {
    if (!this.running) return
    this.owed += realSeconds * this.speed
    let n = 0
    while (this.owed >= this.stepSeconds && n < MAX_STEPS_PER_TICK) {
      if (!this.stepOnce(true)) break
      this.owed -= this.stepSeconds
      n++
    }
    if (n === MAX_STEPS_PER_TICK) this.owed = 0 // fell behind: drop the backlog
    this.changed()
  }

  /** The learner changes an input. Logged so that a replay repeats it. */
  setInput(id: string, value: unknown): SetResult {
    const result = this.store.set(id, value, { paused: !this.running })
    if (result.ok && result.value !== null) {
      // a new input changes the future: forget the old future's log and checkpoints
      this.reached = this.steps
      this.log = this.log.filter((e) => e.step <= this.steps && !(e.step === this.steps && e.id === id))
      this.checkpoints = this.checkpoints.filter((c) => c.step <= this.steps)
      this.log.push({ step: this.steps, id, value: result.value as number | boolean })
    }
    this.changed()
    return result
  }

  /** Start over from the current scenario's values (or the scene's defaults). */
  reset(): void {
    this.running = false
    this.owed = 0
    this.steps = 0
    this.reached = 0
    this.log = []
    this.model.reset()
    this.store.reset()
    this.store.setInputs(this.baseline)
    this.checkpoints = []
    this.checkpoint()
    this.changed()
  }

  /** Switch scenario: its values become the starting point, and the run starts over. */
  applyScenario(id: string): boolean {
    const scenario = this.scene.scenarios?.find((s) => s.id === id)
    if (!scenario) return false
    this.baseline = { ...scenario.values }
    this.scenarioId = id
    this.reset()
    return true
  }

  /** Go to the state after exactly `step` steps, without creating any new inputs or events. */
  seekTo(step: number): void {
    this.running = false
    this.owed = 0
    const target = Math.max(0, Math.floor(step))
    if (target < this.steps) {
      // Going back: restore the nearest checkpoint before the target. History is only ever
      // appended to, so restoring cuts it to the length it had at that checkpoint.
      const from = [...this.checkpoints].reverse().find((c) => c.step <= target) ?? this.checkpoints[0]
      this.model.restore(from.model)
      this.store.restore(from.store)
      this.steps = from.step
    }
    // Going forward always continues from where we are, so no step's history is skipped.
    while (this.steps < target) if (!this.stepOnce(false)) break
    this.applyLogged(this.steps) // inputs the learner changed at exactly this boundary
    this.changed()
  }

  // ---- internals ---------------------------------------------------------------------------

  private stepOnce(live: boolean): boolean {
    this.applyLogged(this.steps)
    const params = this.readParams()
    if (!params) return false // a parameter is unavailable (for example a formula divided by 0)
    const { events, outputs } = this.model.step(params)
    this.steps++
    this.reached = Math.max(this.reached, this.steps)
    this.store.writeOutputs(this.mapOutputs(outputs))
    this.store.recordHistory(this.seconds)
    if (this.steps % this.checkpointEvery === 0) this.checkpoint()
    if (live && events.length > 0) this.eventListeners.forEach((fn) => fn(events))
    return true
  }

  private applyLogged(step: number): void {
    const due: Record<string, number | boolean> = {}
    for (const e of this.log) if (e.step === step) due[e.id] = e.value
    if (Object.keys(due).length > 0) this.store.setInputs(due)
  }

  private readParams(): QueueParams | null {
    const get = (name: string) => this.store.get(this.sim.params[name])
    const [a, s, c] = [get('arrivalRate'), get('serviceRate'), get('capacity')]
    if (typeof a !== 'number' || typeof s !== 'number' || typeof c !== 'number') return null
    if (!(a > 0) || !(s > 0) || !(c >= 0)) return null
    return { arrivalRate: a, serviceRate: s, capacity: Math.floor(c) }
  }

  private mapOutputs(outputs: object): Record<string, number> {
    const values: Record<string, number> = {}
    for (const [name, id] of Object.entries(this.sim.outputs)) {
      values[id] = (outputs as Record<string, number>)[name]
    }
    return values
  }

  private checkpoint(): void {
    if (this.checkpoints.some((c) => c.step === this.steps)) return
    this.checkpoints.push({ step: this.steps, model: this.model.snapshot(), store: this.store.snapshot() })
  }

  private makeState(): RunnerState {
    return {
      running: this.running,
      steps: this.steps,
      reached: this.reached,
      seconds: this.seconds,
      speed: this.speed,
      scenarioId: this.scenarioId,
    }
  }

  private changed(): void {
    this.state = this.makeState() // a new object each time, so React can see the change
    this.stateListeners.forEach((fn) => fn())
  }
}
