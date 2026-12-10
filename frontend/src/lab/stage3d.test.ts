import { cardSize, nameLines, textWidth, visibleSides, zoneOutline } from './stage3d'

const view = { projection: 'isometric' as const, scale: 10 }

test('from the starting view a box shows its right and its left side; turning shows the other two', () => {
  const sides = (yawDeg: number) => visibleSides({ ...view, yaw: (yawDeg * Math.PI) / 180 }, 1).map((s) => s.shade).sort()
  for (const yaw of [0, 45, 90, 135, 180, -90, 200, 300]) expect(visibleSides({ ...view, yaw: (yaw * Math.PI) / 180 }, 1).length).toBeGreaterThanOrEqual(1)
  expect(visibleSides(view, 1).map((s) => s.to.join(','))).toEqual(['1,1', '-1,1']) // the +x and +y faces
  expect(sides(0)).toEqual(['left', 'right'])
  expect(sides(90)).toEqual(['left', 'right'])
  const turned = visibleSides({ ...view, yaw: Math.PI }, 1).map((s) => s.to.join(','))
  expect(turned).toEqual(['1,-1', '-1,-1']) // half a turn: the faces that were hidden
})

test('sizes of cards grow with their text', () => {
  expect(textWidth('abcd', 10)).toBeLessThan(textWidth('abcdefgh', 10))
  const small = cardSize('Result', ['ok'])
  const big = cardSize('Observation', ['Contoso  Q2 $1.2M  Q3 $1.9M', 'Fabrikam  Q2 $2.0M'])
  expect(big.w).toBeGreaterThan(small.w)
  expect(big.h).toBeGreaterThan(small.h)
})

test('a zone hugs its members and leaves out an element between them', () => {
  const area = (ring: readonly (readonly [number, number])[]) => Math.abs(ring.reduce((s, [x, y], i) => { const [u, v] = ring[(i + 1) % ring.length]; return s + x * v - u * y }, 0)) / 2
  const inside = (ring: readonly (readonly [number, number])[], [x, y]: readonly [number, number]) =>
    ring.reduce((c, [x1, y1], i) => { const [x2, y2] = ring[(i + 1) % ring.length]; return (y1 > y) !== (y2 > y) && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1 ? !c : c }, false)
  const joined = zoneOutline([[0, 0], [4, 0]], [])
  expect(joined).toHaveLength(1)
  expect(area(joined[0])).toBeCloseTo(6.5 * 2.5)
  const split = zoneOutline([[0, 0], [4, 0]], [[2, 0]])
  expect(split).toHaveLength(2)
  expect(split.some((r) => inside(r, [2, 0]))).toBe(false)
})

test('a long name breaks into two lines at the space nearest its middle; a short one stays whole', () => {
  expect(nameLines('Resolver')).toEqual(['Resolver'])
  expect(nameLines('Client browser running on a laptop in a busy coffee shop')).toEqual(['Client browser running on a', 'laptop in a busy coffee shop'])
  expect(nameLines('Supercalifragilisticexpialidociousandmore'.repeat(2))).toHaveLength(1) // nowhere to break
})
