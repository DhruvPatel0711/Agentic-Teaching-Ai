import { project, unproject, type View } from './projection'

const iso: View = { projection: 'isometric', scale: 10, heightScale: 8 }
const flat: View = { projection: 'flat', scale: 10 }

test('isometric projection follows the 2:1 formula', () => {
  expect(project({ x: 0, y: 0 }, iso)).toEqual({ x: 0, y: 0 })
  expect(project({ x: 4, y: 0 }, iso)).toEqual({ x: 40, y: 20 })
  expect(project({ x: 0, y: 4 }, iso)).toEqual({ x: -40, y: 20 })
  expect(project({ x: 4, y: 4 }, iso)).toEqual({ x: 0, y: 40 })
  expect(project({ x: 2, y: 2, z: 3 }, iso)).toEqual({ x: 0, y: 20 - 24 }) // height lifts it up
})

test('flat projection is a plain scale', () => {
  expect(project({ x: 3, y: 2 }, flat)).toEqual({ x: 30, y: 20 })
  expect(project({ x: 3, y: 2 }, { ...flat, originX: 5, originY: 7 })).toEqual({ x: 35, y: 27 })
})

test('unproject undoes project on the ground, in both modes', () => {
  for (const view of [iso, flat, { ...iso, originX: 100, originY: 50 }]) {
    for (const p of [{ x: 0, y: 0 }, { x: 3, y: 5 }, { x: 12, y: 2 }, { x: -2, y: 7.5 }]) {
      const back = unproject(project(p, view), view)
      expect(back.x).toBeCloseTo(p.x)
      expect(back.y).toBeCloseTo(p.y)
    }
  }
})

test('things further along x and y are drawn lower, so nearer things overlap farther ones', () => {
  const far = project({ x: 6, y: 6 }, iso)
  const near = project({ x: 1, y: 1 }, iso)
  expect(far.y).toBeGreaterThan(near.y)
})
