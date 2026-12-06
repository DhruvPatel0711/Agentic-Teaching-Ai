// World coordinates (x, y, z) are what a scene says; screen coordinates are what we draw.
// Keeping them apart means layout and animation never depend on how the scene is viewed.
//
// "isometric" here is the common 2:1 dimetric look used in diagrams:
//   screenX = (x - y) * s
//   screenY = (x + y) * s * tilt - z * h        (tilt 0.5 is exactly 2:1)
// The learner can turn the whole scene (yaw, around a pivot on the ground) and tip it (tilt), so
// the same world can be looked at from any side. Turning happens before projecting; the scene
// itself never changes.
export type Projection = 'flat' | 'isometric'

export interface View {
  projection: Projection
  scale: number // screen units per world unit
  heightScale?: number // screen units per world unit of height (z); defaults to scale
  originX?: number
  originY?: number
  /** Radians the world is turned around `pivot` before it is drawn; 0 is the scene's own view. */
  yaw?: number
  pivot?: { x: number; y: number }
  /** How steeply the ground is seen, 0.25 (nearly from the side) to 0.9 (nearly from above); 0.5 is 2:1. */
  tilt?: number
}

export interface Point {
  x: number
  y: number
}

/** A ground position turned by the view's yaw around its pivot. */
export function turn(x: number, y: number, view: View): Point {
  const yaw = view.yaw ?? 0
  if (yaw === 0) return { x, y }
  const px = view.pivot?.x ?? 0
  const py = view.pivot?.y ?? 0
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  return { x: px + (x - px) * c - (y - py) * s, y: py + (x - px) * s + (y - py) * c }
}

export function project(world: { x: number; y: number; z?: number }, view: View): Point {
  const { z = 0 } = world
  const { scale: s, originX = 0, originY = 0 } = view
  const h = view.heightScale ?? s
  if (view.projection === 'flat') return { x: originX + world.x * s, y: originY + world.y * s - z * h }
  const { x, y } = turn(world.x, world.y, view)
  const k = view.tilt ?? 0.5
  return { x: originX + (x - y) * s, y: originY + (x + y) * s * k - z * h }
}

/** How near to the viewer a ground position is after turning; larger is nearer. Used to draw back to front. */
export function depth(world: { x: number; y: number }, view: View): number {
  if (view.projection === 'flat') return world.y
  const t = turn(world.x, world.y, view)
  return t.x + t.y
}

/** The world position on the ground (z = 0) that a screen point shows; used for pointer input. */
export function unproject(screen: Point, view: View): Point {
  const { scale: s, originX = 0, originY = 0 } = view
  const sx = screen.x - originX
  const sy = screen.y - originY
  if (view.projection === 'flat') return { x: sx / s, y: sy / s }
  const k = view.tilt ?? 0.5
  // sx = (x - y) s and sy = (x + y) s k  =>  x = sx / (2s) + sy / (2 s k),  y = sy / (2 s k) - sx / (2s)
  const rx = sx / (2 * s) + sy / (2 * s * k)
  const ry = sy / (2 * s * k) - sx / (2 * s)
  const yaw = view.yaw ?? 0
  if (yaw === 0) return { x: rx, y: ry }
  const px = view.pivot?.x ?? 0
  const py = view.pivot?.y ?? 0
  const c = Math.cos(-yaw)
  const sn = Math.sin(-yaw)
  return { x: px + (rx - px) * c - (ry - py) * sn, y: py + (rx - px) * sn + (ry - py) * c }
}

/** Bounding box of world points after projection, for fitting a scene into its frame. */
export function bounds(points: Point[]): { minX: number; minY: number; maxX: number; maxY: number } {
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) }
}
