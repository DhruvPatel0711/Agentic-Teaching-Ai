import { HOME, between, drag, limit, normalizeYaw, panBy, same, target, zoomAt } from './camera'

test('dragging sideways turns the scene and up or down tips it, inside limits', () => {
  const c = drag(HOME, 100, 50)
  expect(c.yaw).toBeCloseTo(-40)
  expect(c.tilt).toBeCloseTo(0.6)
  expect(drag(HOME, 0, 10_000).tilt).toBe(0.9)
  expect(drag(HOME, 0, -10_000).tilt).toBe(0.25)
})

test('yaw wraps to the range -180 to 180', () => {
  expect(normalizeYaw(190)).toBe(-170)
  expect(normalizeYaw(-190)).toBe(170)
  expect(normalizeYaw(360)).toBe(0)
  expect(normalizeYaw(180)).toBe(180)
})

test('zooming keeps the point under the pointer where it was', () => {
  const at = { x: 100, y: 60 }
  const z = zoomAt({ ...HOME, panX: 10, panY: -5 }, 2, at)
  expect(z.zoom).toBe(2)
  // a world point at screen position p (before zoom, with pan) sits at pan + p*zoom; under the pointer it must not move
  const before = { x: (at.x - 10) / 1, y: (at.y + 5) / 1 }
  expect(z.panX + before.x * z.zoom).toBeCloseTo(at.x)
  expect(z.panY + before.y * z.zoom).toBeCloseTo(at.y)
  expect(zoomAt(HOME, 100, at).zoom).toBe(2.5)
  expect(zoomAt(HOME, 0.001, at).zoom).toBe(0.6)
})

test('a step brings the camera to its view and clears any pan, keeping what it does not mention', () => {
  const t = target({ ...HOME, yaw: 20, zoom: 1.2, panX: 50 }, { yaw: -60 })
  expect(t).toEqual({ yaw: -60, tilt: 0.5, zoom: 1.2, panX: 0, panY: 0 })
  expect(target(HOME, { zoom: 9 }).zoom).toBe(2.5)
})

test('moving between two views takes the short way round and ends exactly there', () => {
  const a = { ...HOME, yaw: 170 }
  const b = { ...HOME, yaw: -170 }
  expect(between(a, b, 0.5).yaw).toBeCloseTo(180, 0) // through 180, not back through 0
  expect(between(a, b, 1).yaw).toBeCloseTo(190)
  expect(between(a, b, 0)).toEqual(limit(a) && a)
  expect(same(between(a, b, 1), b)).toBe(true)
  expect(between(HOME, { ...HOME, zoom: 2 }, 0.5).zoom).toBeCloseTo(1.5)
})

test('panning only moves the picture', () => {
  expect(panBy(HOME, 5, -3)).toEqual({ ...HOME, panX: 5, panY: -3 })
  expect(same(HOME, panBy(HOME, 0.2, 0))).toBe(true)
})
