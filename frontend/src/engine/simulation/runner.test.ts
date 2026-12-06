import poc from '../../fixtures/scenes/queueing-poc.json'
import type { Scene } from '../schema/types.generated'
import { validateScene } from '../validate/validate'
import { SimulationRunner } from './runner'

const scene = (): Scene => {
  const r = validateScene(structuredClone(poc))
  if (!r.ok) throw new Error(JSON.stringify(r.issues))
  return r.scene
}
const make = () => new SimulationRunner(scene())
const steps = (r: SimulationRunner, n: number) => {
  for (let i = 0; i < n; i++) r.step()
}
const history = (r: SimulationRunner, id: string) => r.store.history(id).map((p) => p[1])
const fingerprint = (r: SimulationRunner) => ({
  now: r.getState().steps,
  queue: history(r, 'queueLength'),
  util: history(r, 'utilization'),
  served: r.store.get('served'),
  dropped: r.store.get('dropped'),
})

test('stepping advances the clock, writes outputs and keeps history', () => {
  const r = make()
  steps(r, 100)
  expect(r.getState().steps).toBe(100)
  expect(r.seconds).toBeCloseTo(10)
  expect(r.store.get('arrived')).toBeGreaterThan(0)
  expect(history(r, 'queueLength')).toHaveLength(100)
  expect(r.store.history('queueLength')[99][0]).toBeCloseTo(10)
  expect(r.store.get('occupancy')).toBe((r.store.get('queueLength') as number) / 8) // formula follows
})

test('events are reported for animation while live, with the step they happened in', () => {
  const r = make()
  const seen: string[] = []
  r.onEvents((e) => seen.push(...e.map((x) => x.kind)))
  steps(r, 300)
  expect(seen).toContain('arrival')
  expect(seen).toContain('departure')
  expect(seen.filter((k) => k === 'arrival').length).toBe(r.store.get('arrived'))
})

test('capacity can only change while paused', () => {
  const r = make()
  r.start()
  expect(r.setInput('capacity', 4)).toMatchObject({ ok: false, reason: 'locked' })
  expect(r.store.get('capacity')).toBe(8)
  r.pause()
  expect(r.setInput('capacity', 4)).toEqual({ ok: true, value: 4 })
  expect(r.setInput('arrivalRate', 0.4)).toEqual({ ok: true, value: 0.4 })
})

test('tick() simulates real time scaled by speed, and does nothing while paused', () => {
  const r = make()
  r.tick(1)
  expect(r.getState().steps).toBe(0)
  r.start()
  r.tick(1)
  expect(r.getState().steps).toBe(10) // 1 s at 0.1 s per step
  r.setSpeed(5)
  r.tick(1)
  expect(r.getState().steps).toBe(10 + 50)
})

test('replay is exact: going back and forward gives identical history', () => {
  const r = make()
  steps(r, 120)
  r.setInput('arrivalRate', 3)
  steps(r, 120)
  r.setInput('serviceRate', 1.5)
  steps(r, 120)
  const live = fingerprint(r)
  const logSize = JSON.stringify(r.getState())

  r.seekTo(0)
  expect(r.getState().steps).toBe(0)
  expect(history(r, 'queueLength')).toEqual([])
  expect(r.store.get('arrivalRate')).toBe(1) // back to the start values

  r.seekTo(360) // replays both input changes at the right steps
  expect(fingerprint(r)).toEqual(live)

  r.seekTo(200) // somewhere in the middle, via a checkpoint
  expect(r.getState().steps).toBe(200)
  expect(r.store.get('arrivalRate')).toBe(3)
  expect(r.store.get('serviceRate')).toBe(2)
  steps(r, 160) // run forward again: the logged input at step 240 comes back
  expect(fingerprint(r)).toEqual(live)
  expect(logSize).toBeTruthy()
})

test('scrubbing creates no new inputs', () => {
  const r = make()
  steps(r, 100)
  r.setInput('arrivalRate', 2.5)
  steps(r, 100)
  for (const target of [10, 150, 0, 200, 99]) r.seekTo(target)
  r.seekTo(200)
  steps(r, 1)
  const again = make()
  steps(again, 100)
  again.setInput('arrivalRate', 2.5)
  steps(again, 101)
  expect(fingerprint(r)).toEqual(fingerprint(again))
})

test('a new input after going back changes the future', () => {
  const r = make()
  steps(r, 100)
  r.setInput('arrivalRate', 4)
  steps(r, 200)
  const overloaded = r.store.get('arrived') as number

  r.seekTo(100)
  r.setInput('arrivalRate', 0.2) // a different future from step 100
  steps(r, 200)
  expect(r.store.get('arrived')).toBeLessThan(overloaded)
  r.seekTo(300)
  expect(r.store.get('arrivalRate')).toBe(0.2) // the old input at step 100 is gone
})

test('same seed, same inputs: two runners agree; a different seed does not', () => {
  const a = make()
  const b = make()
  steps(a, 200)
  steps(b, 200)
  expect(fingerprint(a)).toEqual(fingerprint(b))
  const other = scene()
  other.simulation!.seed = 99
  const c = new SimulationRunner(other)
  steps(c, 200)
  expect(fingerprint(c)).not.toEqual(fingerprint(a))
})

test('scenarios set the starting values; reset returns to them, not to the scene defaults', () => {
  const r = make()
  expect(r.applyScenario('overload')).toBe(true)
  expect(r.store.get('arrivalRate')).toBe(3)
  expect(r.getState().scenarioId).toBe('overload')
  steps(r, 50)
  r.setInput('arrivalRate', 0.5)
  r.reset()
  expect(r.store.get('arrivalRate')).toBe(3)
  expect(r.getState().steps).toBe(0)
  expect(history(r, 'queueLength')).toEqual([])
  expect(r.store.get('arrived')).toBe(0)
  expect(r.applyScenario('nope')).toBe(false)
})

test('overload behaves like overload; a normal day does not', () => {
  const normal = make()
  normal.applyScenario('normal')
  steps(normal, 3000)
  const over = make()
  over.applyScenario('overload')
  steps(over, 3000)
  expect(normal.store.get('dropped')).toBe(0)
  expect(normal.store.get('load')).toBe(0.5)
  expect(over.store.get('load')).toBe(1.5)
  expect(over.store.get('dropped')).toBeGreaterThan(50)
  expect(over.store.get('dropShare') as number).toBeGreaterThan(0.2)
  expect(over.store.get('utilization') as number).toBeGreaterThan(0.9)
})

test('"reached" is the end of the scrubber: scrubbing keeps it, a new input cuts it', () => {
  const r = make()
  steps(r, 50)
  expect(r.getState().reached).toBe(50)
  r.seekTo(20)
  expect(r.getState().steps).toBe(20)
  expect(r.getState().reached).toBe(50) // the future is still there to scrub forward into
  r.seekTo(50)
  expect(r.getState().steps).toBe(50)
  r.seekTo(20)
  r.setInput('arrivalRate', 2)
  expect(r.getState().reached).toBe(20) // the old future is gone
  r.reset()
  expect(r.getState().reached).toBe(0)
})
