import type { Scene } from '../schema/types.generated'
import { elementPositions } from './layout'

const el = (id: string, position?: { x: number; y: number }) => ({ id, type: 'entity', variant: 'block', label: id, position })
const scene = (elements: unknown[], relations: unknown[] = []) =>
  ({ schemaVersion: '1.0.0', metadata: { title: 't' }, variables: [], elements, relations }) as unknown as Scene

test('authored positions are never moved', () => {
  const p = elementPositions(scene([el('a', { x: 3, y: 4 }), el('b', { x: 0, y: 0 })]))
  expect(p.get('a')).toEqual({ x: 3, y: 4 })
  expect(p.get('b')).toEqual({ x: 0, y: 0 })
})

test('unpositioned elements follow the connectors left to right and do not overlap', () => {
  const p = elementPositions(
    scene([el('a'), el('b'), el('c')], [
      { id: 'r1', source: 'a', target: 'b', direction: 'directed' },
      { id: 'r2', source: 'a', target: 'c', direction: 'directed' },
    ]),
  )
  expect(p.get('a')!.x).toBeLessThan(p.get('b')!.x)
  expect(p.get('b')!.y).not.toBeCloseTo(p.get('c')!.y, 0)
})

test('computed ones start to the right of authored ones', () => {
  const p = elementPositions(scene([el('fixed', { x: 5, y: 1 }), el('free')]))
  expect(p.get('free')!.x).toBeGreaterThan(5)
})

test('authored positions that crowd each other are laid out again, apart', () => {
  const p = elementPositions(scene([el('a', { x: 0, y: 0 }), el('b', { x: 0.5, y: 0.3 })], [{ id: 'r', source: 'a', target: 'b', direction: 'directed' }]))
  const a = p.get('a')!
  const b = p.get('b')!
  expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(1.8)
  expect(a.x).toBeLessThan(b.x)
})

test('a tight layout is spread out, keeping its shape', () => {
  const p = elementPositions(scene([el('a', { x: 0, y: 0 }), el('b', { x: 2, y: 0 }), el('c', { x: 2, y: 2 })]))
  expect(p.get('b')).toEqual({ x: 4, y: 0 })
  expect(p.get('c')).toEqual({ x: 4, y: 4 })
})

test('a hub with many spokes splits into columns, and a long chain snakes into rows', () => {
  const spokes = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']
  const hub = elementPositions(scene([el('hub'), ...spokes.map((s) => el(s))], spokes.map((s) => ({ id: s, source: 'hub', target: s, direction: 'directed' }))))
  expect(new Set(spokes.map((s) => hub.get(s)!.x)).size).toBe(2) // two columns of four
  const ids = Array.from({ length: 10 }, (_, i) => `k${i}`)
  const chain = elementPositions(scene(ids.map((id) => el(id)), ids.slice(1).map((id, i) => ({ id: `r${i}`, source: ids[i], target: id, direction: 'directed' }))))
  expect(new Set(ids.map((id) => chain.get(id)!.y)).size).toBe(2) // two rows
  expect(chain.get('k5')!.x).toBe(chain.get('k4')!.x) // the turn: the next part sits under the last
})
