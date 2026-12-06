// A single-server queue with a limited waiting line (an M/M/1/K system):
//   customers arrive at random at `arrivalRate` per second,
//   one server serves one customer at a time, taking `1 / serviceRate` seconds on average,
//   at most `capacity` customers wait; a customer who finds the line full is turned away.
//
// It is event-driven: time jumps from one event (arrival or departure) to the next, so results
// do not depend on how finely time is sliced. All randomness comes from a seeded generator, so
// the same seed and the same inputs always give the same run. No React, no DOM.
import { Rng } from './rng'

export interface QueueParams {
  arrivalRate: number // customers per second
  serviceRate: number // customers per second the server can finish
  capacity: number // customers who may wait (not counting the one being served)
}

export interface QueueOutputs {
  queueLength: number
  inService: number
  utilization: number // share of recent time the server was busy, 0..1
  throughput: number // customers finished per second, recently
  avgWait: number // average time recent customers waited before service started
  arrived: number
  served: number
  dropped: number
}

export type SimEventKind = 'arrival' | 'start' | 'departure' | 'drop'
export interface SimEvent {
  kind: SimEventKind
  at: number // simulated seconds
}

const WINDOW_SECONDS = 20 // "recent" for utilization and throughput
const WAITS_KEPT = 30 // "recent" for the average wait

interface Snapshot {
  time: number
  waiting: number[] // arrival times of waiting customers, oldest first
  serving: { startedAt: number } | null
  nextArrival: number | null
  nextDeparture: number | null
  arrived: number
  served: number
  dropped: number
  rng: number
  last: QueueParams | null
  busy: number[]
  finished: number[]
  waits: number[]
}

export class QueueModel {
  private rng: Rng
  private time = 0
  private waiting: number[] = []
  private serving: { startedAt: number } | null = null
  private nextArrival: number | null = null
  private nextDeparture: number | null = null
  private arrived = 0
  private served = 0
  private dropped = 0
  private last: QueueParams | null = null // parameters at the previous step
  private busy: number[] = [] // per step: seconds the server was busy
  private finished: number[] = [] // per step: customers finished
  private waits: number[] = []
  private readonly stepsInWindow: number
  private readonly seed: number
  private readonly stepSeconds: number

  constructor(seed: number, stepSeconds: number) {
    this.seed = seed
    this.stepSeconds = stepSeconds
    this.rng = new Rng(seed)
    this.stepsInWindow = Math.max(1, Math.round(WINDOW_SECONDS / stepSeconds))
  }

  /** Advance simulated time by `stepSeconds` using the given parameters. */
  step(p: QueueParams): { events: SimEvent[]; outputs: QueueOutputs } {
    const events: SimEvent[] = []
    const end = this.time + this.stepSeconds

    // Exponential waits are memoryless, so a changed rate just draws a fresh wait from now.
    if (this.nextArrival === null || this.last?.arrivalRate !== p.arrivalRate) {
      this.nextArrival = this.time + this.rng.exponential(p.arrivalRate)
    }
    if (this.serving && this.last && this.last.serviceRate !== p.serviceRate) {
      this.nextDeparture = this.time + this.rng.exponential(p.serviceRate)
    }
    this.last = { ...p }

    let busySeconds = 0
    let finishedNow = 0
    let cursor = this.time
    for (;;) {
      const arrivalDue: boolean = this.nextArrival !== null && this.nextArrival <= end
      const departureDue: boolean = this.nextDeparture !== null && this.nextDeparture <= end
      if (!arrivalDue && !departureDue) break
      // the earlier event goes first; on a tie the departure frees the server first
      const isDeparture: boolean =
        departureDue && (!arrivalDue || this.nextDeparture! <= this.nextArrival!)
      const at: number = isDeparture ? this.nextDeparture! : this.nextArrival!
      if (this.serving) busySeconds += at - cursor
      cursor = at

      if (isDeparture) {
        this.served++
        finishedNow++
        this.serving = null
        this.nextDeparture = null
        events.push({ kind: 'departure', at })
        if (this.waiting.length > 0) this.startService(this.waiting.shift()!, at, p, events)
      } else {
        this.arrived++
        events.push({ kind: 'arrival', at })
        if (!this.serving) this.startService(at, at, p, events)
        else if (this.waiting.length < p.capacity) this.waiting.push(at)
        else {
          this.dropped++
          events.push({ kind: 'drop', at })
        }
        this.nextArrival = at + this.rng.exponential(p.arrivalRate)
      }
    }
    if (this.serving) busySeconds += end - cursor
    this.time = end

    this.busy.push(busySeconds)
    this.finished.push(finishedNow)
    if (this.busy.length > this.stepsInWindow) {
      this.busy.shift()
      this.finished.shift()
    }
    return { events, outputs: this.outputs() }
  }

  private startService(arrivedAt: number, at: number, p: QueueParams, events: SimEvent[]) {
    this.serving = { startedAt: at }
    this.nextDeparture = at + this.rng.exponential(p.serviceRate)
    this.waits.push(at - arrivedAt)
    if (this.waits.length > WAITS_KEPT) this.waits.shift()
    events.push({ kind: 'start', at })
  }

  outputs(): QueueOutputs {
    const seconds = this.busy.length * this.stepSeconds
    const sum = (a: number[]) => a.reduce((x, y) => x + y, 0)
    return {
      queueLength: this.waiting.length,
      inService: this.serving ? 1 : 0,
      utilization: seconds > 0 ? Math.min(1, sum(this.busy) / seconds) : 0,
      throughput: seconds > 0 ? sum(this.finished) / seconds : 0,
      avgWait: this.waits.length > 0 ? sum(this.waits) / this.waits.length : 0,
      arrived: this.arrived,
      served: this.served,
      dropped: this.dropped,
    }
  }

  snapshot(): Snapshot {
    return {
      time: this.time,
      waiting: [...this.waiting],
      serving: this.serving && { ...this.serving },
      nextArrival: this.nextArrival,
      nextDeparture: this.nextDeparture,
      arrived: this.arrived,
      served: this.served,
      dropped: this.dropped,
      rng: this.rng.getState(),
      last: this.last && { ...this.last },
      busy: [...this.busy],
      finished: [...this.finished],
      waits: [...this.waits],
    }
  }

  restore(s: Snapshot): void {
    this.time = s.time
    this.waiting = [...s.waiting]
    this.serving = s.serving && { ...s.serving }
    this.nextArrival = s.nextArrival
    this.nextDeparture = s.nextDeparture
    this.arrived = s.arrived
    this.served = s.served
    this.dropped = s.dropped
    this.rng.setState(s.rng)
    this.last = s.last && { ...s.last }
    this.busy = [...s.busy]
    this.finished = [...s.finished]
    this.waits = [...s.waits]
  }

  reset(): void {
    this.rng = new Rng(this.seed)
    this.restore({
      time: 0, waiting: [], serving: null, nextArrival: null, nextDeparture: null,
      arrived: 0, served: 0, dropped: 0, rng: this.rng.getState(), last: null,
      busy: [], finished: [], waits: [],
    }) // prettier-ignore
  }
}

export type QueueSnapshot = ReturnType<QueueModel['snapshot']>
