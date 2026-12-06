import { cardSize, footprint, hull, textWidth, visibleSides } from './stage3d'

const view = { projection: 'isometric' as const, scale: 10 }

test('the hull of a square with an inner point is the square', () => {
  const h = hull([[0, 0], [4, 0], [4, 4], [0, 4], [2, 2]])
  expect(h).toHaveLength(4)
  expect(h).not.toContainEqual([2, 2])
})

test('a footprint covers every centre with room to spare', () => {
  const f = footprint([[0, 0], [6, 0]], 1)
  const xs = f.map((p) => p[0])
  const ys = f.map((p) => p[1])
  expect([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]).toEqual([-1, 7, -1, 1])
})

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
