import { QueueModel, type QueueParams } from './queue'
import { Rng } from './rng'

const DT = 0.1
const run = (seed: number, p: QueueParams, seconds: number) => {
  const m = new QueueModel(seed, DT)
  let out = m.outputs()
  for (let i = 0; i < seconds / DT; i++) out = m.step(p).outputs
  return { m, out }
}

test('the random generator repeats for the same seed and differs for another', () => {
  const a = new Rng(5)
  const b = new Rng(5)
  const seqA = Array.from({ length: 5 }, () => a.next())
  expect(Array.from({ length: 5 }, () => b.next())).toEqual(seqA)
  expect(Array.from({ length: 5 }, () => new Rng(6).next())).not.toEqual(seqA)
  expect(seqA.every((x) => x >= 0 && x < 1)).toBe(true)
})

test('exponential waits average 1 / rate', () => {
  const r = new Rng(1)
  const mean = Array.from({ length: 20000 }, () => r.exponential(4)).reduce((a, b) => a + b) / 20000
  expect(mean).toBeGreaterThan(0.24)
  expect(mean).toBeLessThan(0.26)
})

test('same seed and inputs give exactly the same run', () => {
  const p = { arrivalRate: 1.5, serviceRate: 2, capacity: 5 }
  expect(run(3, p, 120).out).toEqual(run(3, p, 120).out)
  expect(run(4, p, 120).out).not.toEqual(run(3, p, 120).out)
})

test('no customer is ever lost or invented', () => {
  for (const arrivalRate of [0.5, 2, 6]) {
    const { out } = run(11, { arrivalRate, serviceRate: 2, capacity: 4 }, 200)
    expect(out.arrived).toBe(out.served + out.dropped + out.queueLength + out.inService)
    expect(out.queueLength).toBeLessThanOrEqual(4)
  }
})

test('a comfortable server: busy about arrival/service of the time, nobody turned away', () => {
  const { out } = run(21, { arrivalRate: 1, serviceRate: 2, capacity: 20 }, 2000)
  expect(out.dropped).toBe(0)
  expect(out.throughput).toBeGreaterThan(0.8)
  expect(out.throughput).toBeLessThan(1.2) // about the arrival rate
  expect(out.utilization).toBeGreaterThan(0.35)
  expect(out.utilization).toBeLessThan(0.65) // about 1 / 2
})

test('an overloaded server: always busy, line full, customers turned away, output capped by service rate', () => {
  const { out } = run(22, { arrivalRate: 4, serviceRate: 2, capacity: 8 }, 600)
  expect(out.utilization).toBeGreaterThan(0.95)
  expect(out.queueLength).toBeGreaterThanOrEqual(7)
  expect(out.dropped).toBeGreaterThan(out.arrived * 0.3)
  // Long-run output is what the server can do (2 per second). The 20-second "recent" reading
  // is noisy (about 40 +/- 6 customers per window), so it only gets a loose check.
  expect(out.served / 600).toBeGreaterThan(1.8)
  expect(out.served / 600).toBeLessThan(2.2)
  expect(out.throughput).toBeGreaterThan(1)
  expect(out.throughput).toBeLessThan(3)
  expect(out.avgWait).toBeGreaterThan(2) // a full line of 8 at 2 per second is about 4 s
})

test('the result does not depend on how finely time is sliced for the same events', () => {
  // A wait is drawn when an event happens, so the same seed gives the same events either way.
  const p = { arrivalRate: 1, serviceRate: 2, capacity: 8 }
  const coarse = new QueueModel(9, 0.1)
  const fine = new QueueModel(9, 0.05)
  for (let i = 0; i < 400; i++) coarse.step(p)
  for (let i = 0; i < 800; i++) fine.step(p)
  expect(fine.outputs().arrived).toBe(coarse.outputs().arrived)
  expect(fine.outputs().served).toBe(coarse.outputs().served)
})

test('changing a rate mid-run takes effect', () => {
  const m = new QueueModel(31, DT)
  const calm = { arrivalRate: 0.5, serviceRate: 2, capacity: 50 }
  for (let i = 0; i < 600; i++) m.step(calm)
  const before = m.outputs().arrived
  for (let i = 0; i < 600; i++) m.step({ ...calm, arrivalRate: 4 })
  expect(m.outputs().arrived - before).toBeGreaterThan(120) // 4/s for 60 s is about 240
})

test('snapshot and restore reproduce the future exactly', () => {
  const p = { arrivalRate: 2.5, serviceRate: 2, capacity: 6 }
  const m = new QueueModel(41, DT)
  for (let i = 0; i < 300; i++) m.step(p)
  const snap = m.snapshot()
  const future = Array.from({ length: 300 }, () => m.step(p))
  m.restore(snap)
  const again = Array.from({ length: 300 }, () => m.step(p))
  expect(again).toEqual(future)
  // the snapshot is a copy: stepping on does not change it
  expect(snap.arrived).toBeLessThan(m.outputs().arrived)
})

test('reset starts over from the seed', () => {
  const p = { arrivalRate: 2, serviceRate: 2, capacity: 6 }
  const m = new QueueModel(51, DT)
  const first = Array.from({ length: 100 }, () => m.step(p).outputs)
  m.reset()
  expect(m.outputs().arrived).toBe(0)
  expect(Array.from({ length: 100 }, () => m.step(p).outputs)).toEqual(first)
})
