// World coordinates (x, y, z) are what a scene says; screen coordinates are what we draw.
// Keeping them apart means layout and animation never depend on how the scene is viewed.
//
// "isometric" here is the common 2:1 dimetric look used in diagrams:
//   screenX = (x - y) * s
//   screenY = (x + y) * s / 2 - z * h
export type Projection = 'flat' | 'isometric'

export interface View {
  projection: Projection
  scale: number // screen units per world unit
  heightScale?: number // screen units per world unit of height (z); defaults to scale
  originX?: number
  originY?: number
}

export interface Point {
  x: number
  y: number
}

export function project(world: { x: number; y: number; z?: number }, view: View): Point {
  const { x, y, z = 0 } = world
  const { scale: s, originX = 0, originY = 0 } = view
  const h = view.heightScale ?? s
  if (view.projection === 'flat') return { x: originX + x * s, y: originY + y * s - z * h }
  return { x: originX + (x - y) * s, y: originY + ((x + y) * s) / 2 - z * h }
}

/** The world position on the ground (z = 0) that a screen point shows; used for pointer input. */
export function unproject(screen: Point, view: View): Point {
  const { scale: s, originX = 0, originY = 0 } = view
  const sx = screen.x - originX
  const sy = screen.y - originY
  if (view.projection === 'flat') return { x: sx / s, y: sy / s }
  // sx = (x - y) s and sy = (x + y) s / 2  =>  x = sx / (2s) + sy / s,  y = sy / s - sx / (2s)
  return { x: sx / (2 * s) + sy / s, y: sy / s - sx / (2 * s) }
}

/** Bounding box of world points after projection, for fitting a scene into its frame. */
export function bounds(points: Point[]): { minX: number; minY: number; maxX: number; maxY: number } {
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) }
}
