import { along, CLEAR, route } from './route'

const near = (path: { x: number; y: number }[], c: { x: number; y: number }) =>
  path.slice(1).some((q, i) => {
    const a = path[i]
    for (let t = 0; t <= 1; t += 0.05) if (Math.hypot(a.x + (q.x - a.x) * t - c.x, a.y + (q.y - a.y) * t - c.y) < CLEAR) return true
    return false
  })

test('a connector runs in right angles and bends around an element in the way', () => {
  const block = { x: 4, y: 0 }
  const path = route({ x: 0, y: 0 }, { x: 4, y: 3 }, [block])
  expect(near(path, block)).toBe(false)
  path.slice(1).forEach((q, i) => expect(Math.min(Math.abs(q.x - path[i].x), Math.abs(q.y - path[i].y))).toBeLessThan(1e-6))
})

test('a straight run steps into a side lane when something sits between', () => {
  const block = { x: 2, y: 0 }
  const path = route({ x: 0, y: 0 }, { x: 4, y: 0 }, [block])
  expect(near(path, block)).toBe(false)
})

test('a connector stops short of both ends', () => {
  const path = route({ x: 0, y: 0 }, { x: 4, y: 0 }, [])
  expect(path[0].x).toBeCloseTo(CLEAR)
  expect(path[path.length - 1].x).toBeCloseTo(4 - CLEAR)
})

test('along finds points by distance over every run', () => {
  const p = along([{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 2 }], 0.75)
  expect(p.x).toBeCloseTo(2)
  expect(p.y).toBeCloseTo(1)
})
