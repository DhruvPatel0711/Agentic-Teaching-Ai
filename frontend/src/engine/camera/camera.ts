// The camera: how the learner (or a lesson step) looks at a scene. Pure functions, no React.
// yaw is in degrees (turn the whole scene), tilt is the ground's steepness (0.5 = 2:1), zoom is a
// scale factor, and pan is in screen units.
export interface Camera {
  yaw: number
  tilt: number
  zoom: number
  panX: number
  panY: number
}

export const LIMITS = { tilt: [0.25, 0.9], zoom: [0.6, 2.5] } as const

export const HOME: Camera = { yaw: 0, tilt: 0.5, zoom: 1, panX: 0, panY: 0 }

const clamp = (v: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, v))

export function normalizeYaw(yaw: number): number {
  const y = ((yaw + 180) % 360 + 360) % 360 - 180
  return y === -180 ? 180 : y
}

export function limit(c: Camera): Camera {
  return { ...c, yaw: normalizeYaw(c.yaw), tilt: clamp(c.tilt, LIMITS.tilt), zoom: clamp(c.zoom, LIMITS.zoom) }
}

/** The learner drags: sideways turns the scene, up and down tips it. */
export function drag(c: Camera, dx: number, dy: number): Camera {
  return limit({ ...c, yaw: c.yaw + dx * 0.4, tilt: c.tilt + dy * 0.002 })
}

export function panBy(c: Camera, dx: number, dy: number): Camera {
  return { ...c, panX: c.panX + dx, panY: c.panY + dy }
}

/** Wheel or pinch: zoom towards the pointer so the thing under it stays put. */
export function zoomAt(c: Camera, factor: number, at: { x: number; y: number }): Camera {
  const next = limit({ ...c, zoom: c.zoom * factor })
  const k = next.zoom / c.zoom
  return { ...next, panX: at.x - (at.x - c.panX) * k, panY: at.y - (at.y - c.panY) * k }
}

/** Where a lesson step wants the camera, over the scene's own starting view. */
export function target(base: Camera, step?: { yaw?: number; tilt?: number; zoom?: number }): Camera {
  return limit({ ...base, yaw: step?.yaw ?? base.yaw, tilt: step?.tilt ?? base.tilt, zoom: step?.zoom ?? base.zoom, panX: 0, panY: 0 })
}

/** A point part of the way from one camera to another; yaw takes the shorter way round. */
export function between(a: Camera, b: Camera, t: number): Camera {
  let dy = normalizeYaw(b.yaw - a.yaw)
  if (dy === 180 && b.yaw < a.yaw) dy = -180
  const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2 // ease in and out
  const mix = (x: number, y: number) => x + (y - x) * e
  return { yaw: a.yaw + dy * e, tilt: mix(a.tilt, b.tilt), zoom: mix(a.zoom, b.zoom), panX: mix(a.panX, b.panX), panY: mix(a.panY, b.panY) }
}

export const same = (a: Camera, b: Camera) =>
  Math.abs(normalizeYaw(a.yaw - b.yaw)) < 0.5 && Math.abs(a.tilt - b.tilt) < 0.005 && Math.abs(a.zoom - b.zoom) < 0.005 && Math.abs(a.panX - b.panX) < 1 && Math.abs(a.panY - b.panY) < 1
