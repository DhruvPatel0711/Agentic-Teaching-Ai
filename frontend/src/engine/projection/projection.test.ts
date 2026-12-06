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

import { depth, turn, project as projectIt, unproject as unprojectIt } from './projection'

describe('turning the scene', () => {
  const base = { projection: 'isometric' as const, scale: 10 }
  test('no yaw and the default tilt give exactly the 2:1 view as before', () => {
    expect(projectIt({ x: 2, y: 1, z: 1 }, base)).toEqual({ x: 10, y: 15 - 10 })
  })
  test('a quarter turn about the pivot swaps the sides: what was far left becomes far right', () => {
    const v = { ...base, yaw: Math.PI / 2, pivot: { x: 0, y: 0 } }
    const a = projectIt({ x: 4, y: 0 }, v)
    const b = projectIt({ x: 0, y: 4 }, base)
    expect(a.x).toBeCloseTo(b.x)
    expect(a.y).toBeCloseTo(b.y)
  })
  test('a full turn comes back to where it started', () => {
    const v = { ...base, yaw: Math.PI * 2, pivot: { x: 3, y: 3 } }
    const p = projectIt({ x: 5, y: 1 }, v)
    const q = projectIt({ x: 5, y: 1 }, base)
    expect(p.x).toBeCloseTo(q.x)
    expect(p.y).toBeCloseTo(q.y)
  })
  test('tilting changes only the vertical spread of the ground', () => {
    const flatter = projectIt({ x: 4, y: 4 }, { ...base, tilt: 0.3 })
    const steeper = projectIt({ x: 4, y: 4 }, { ...base, tilt: 0.8 })
    expect(flatter.x).toBe(steeper.x)
    expect(steeper.y).toBeGreaterThan(flatter.y)
  })
  test('unproject undoes project for any yaw and tilt', () => {
    for (const yaw of [0, 0.7, -1.9, 3]) {
      for (const tilt of [0.3, 0.5, 0.85]) {
        const v = { ...base, yaw, tilt, pivot: { x: 2, y: 5 }, originX: 40, originY: -20 }
        const w = { x: 6.5, y: -1.25 }
        const back = unprojectIt(projectIt(w, v), v)
        expect(back.x).toBeCloseTo(w.x)
        expect(back.y).toBeCloseTo(w.y)
      }
    }
  })
  test('depth orders things from far to near and follows the turn', () => {
    expect(depth({ x: 0, y: 0 }, base)).toBeLessThan(depth({ x: 3, y: 3 }, base))
    const v = { ...base, yaw: Math.PI, pivot: { x: 0, y: 0 } }
    expect(depth({ x: 3, y: 3 }, v)).toBeLessThan(depth({ x: 0, y: 0 }, v)) // half a turn: near becomes far
    expect(turn(1, 0, { ...base, yaw: Math.PI / 2 }).y).toBeCloseTo(1)
  })
})
