import poc from '../../fixtures/scenes/queueing-poc.json'
import type { Scene } from '../schema/types.generated'
import { VariableStore } from './store'

const make = () => new VariableStore((poc as unknown as Scene).variables)
const live = { paused: false }
const paused = { paused: true }

test('starts at the initial values and computes formulas', () => {
  const s = make()
  expect(s.get('arrivalRate')).toBe(1)
  expect(s.get('load')).toBe(0.5) // 1 / 2
  expect(s.get('crowdSize')).toBe(4)
  expect(s.get('dropShare')).toBe(0) // arrived is 0, so the formula's else-branch
})

test('changing an input recomputes dependent formulas', () => {
  const s = make()
  expect(s.set('arrivalRate', 3, live)).toEqual({ ok: true, value: 3 })
  expect(s.get('load')).toBe(1.5)
  expect(s.get('crowdSize')).toBe(12)
})

test('inputs are snapped to their step, range and type', () => {
  const s = make()
  s.set('arrivalRate', 0.34, live)
  expect(s.get('arrivalRate')).toBe(0.3)
  s.set('arrivalRate', 99, live)
  expect(s.get('arrivalRate')).toBe(5) // max
  s.set('arrivalRate', '2.2', live) // from a text box
  expect(s.get('arrivalRate')).toBe(2.2)
  s.set('capacity', 6.6, paused)
  expect(s.get('capacity')).toBe(7) // whole numbers only
})

test('bad input is refused, with a reason', () => {
  const s = make()
  expect(s.set('arrivalRate', 'abc', live)).toMatchObject({ ok: false, reason: 'invalid' })
  expect(s.set('arrivalRate', NaN, live)).toMatchObject({ ok: false, reason: 'invalid' })
  expect(s.set('queueLength', 5, live)).toMatchObject({ ok: false, reason: 'not-input' })
  expect(s.set('load', 5, live)).toMatchObject({ ok: false, reason: 'not-input' })
  expect(s.set('nope', 5, live)).toMatchObject({ ok: false, reason: 'unknown' })
  expect(s.get('arrivalRate')).toBe(1) // nothing changed
})

test('"paused" inputs can only change while paused', () => {
  const s = make()
  const refused = s.set('capacity', 12, live)
  expect(refused).toMatchObject({ ok: false, reason: 'locked' })
  expect(refused.ok === false && refused.message).toMatch(/Pause first/)
  expect(s.set('capacity', 12, paused)).toEqual({ ok: true, value: 12 })
})

test('listeners hear only about what changed, once per batch', () => {
  const s = make()
  const arrival = vi.fn()
  const service = vi.fn()
  const load = vi.fn()
  const all = vi.fn()
  s.subscribe('arrivalRate', arrival)
  s.subscribe('serviceRate', service)
  s.subscribe('load', load)
  s.subscribeAll(all)
  s.set('arrivalRate', 2, live)
  expect(arrival).toHaveBeenCalledTimes(1)
  expect(load).toHaveBeenCalledTimes(1) // its formula's result changed
  expect(service).not.toHaveBeenCalled()
  expect(all).toHaveBeenCalledTimes(1)
  s.set('arrivalRate', 2, live) // same value: nobody is told
  expect(all).toHaveBeenCalledTimes(1)
})

test('a listener never sees half-updated values', () => {
  const s = make()
  const seen: number[] = []
  s.subscribe('arrivalRate', () => seen.push(s.get('load') as number))
  s.set('arrivalRate', 4, live)
  expect(seen).toEqual([2]) // load was already recomputed: 4 / 2
})

test('only the simulation can write outputs', () => {
  const s = make()
  s.writeOutputs({ queueLength: 3, arrivalRate: 5, load: 9 })
  expect(s.get('queueLength')).toBe(3)
  expect(s.get('arrivalRate')).toBe(1) // inputs ignored here
  expect(s.get('load')).toBe(0.5)
  s.writeOutputs({ queueLength: 4, capacity: 8 })
  expect(s.get('occupancy')).toBe(0.5) // 4 / 8, formula follows output
})

test('history records marked variables; snapshot and restore cut it back', () => {
  const s = make()
  s.writeOutputs({ queueLength: 1 })
  s.recordHistory(0.1)
  const snap = s.snapshot()
  s.writeOutputs({ queueLength: 2 })
  s.recordHistory(0.2)
  s.writeOutputs({ queueLength: 3 })
  s.recordHistory(0.3)
  expect(s.history('queueLength').map((p) => p[1])).toEqual([1, 2, 3])
  expect(s.history('dropped')).toEqual([]) // not marked for history
  s.restore(snap)
  expect(s.get('queueLength')).toBe(1)
  expect(s.history('queueLength')).toEqual([[0.1, 1]])
})

test('reset returns to the starting state and clears history', () => {
  const s = make()
  s.set('arrivalRate', 4, live)
  s.writeOutputs({ queueLength: 5 })
  s.recordHistory(1)
  s.reset()
  expect(s.get('arrivalRate')).toBe(1)
  expect(s.get('queueLength')).toBe(0)
  expect(s.history('queueLength')).toEqual([])
})

test('a formula loop is rejected when the store is built', () => {
  expect(
    () =>
      new VariableStore([
        { id: 'a', type: 'number', initialValue: 0, role: 'derived', expression: 'b + 1' },
        { id: 'b', type: 'number', initialValue: 0, role: 'derived', expression: 'a + 1' },
      ]),
  ).toThrow(/loop/)
})
