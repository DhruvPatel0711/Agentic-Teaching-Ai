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
