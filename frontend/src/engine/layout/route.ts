// Connectors run along the ground grid in right angles, like Scaleboard's, and pick the bend that
// misses the other elements. Routing happens in world space, so it holds however the scene turns.
import type { World } from './layout'

/** How far around an element's centre a connector keeps clear, in world units. */
export const CLEAR = 0.75

function hits(a: World, b: World, c: World, r: number): boolean {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy || 1
  const t = Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.y - a.y) * dy) / len2))
  return Math.hypot(a.x + t * dx - c.x, a.y + t * dy - c.y) < r
}

const blocked = (path: World[], others: readonly World[]) =>
  others.filter((c) => path.slice(1).some((q, i) => hits(path[i], q, c, CLEAR))).length

/** The corner points from a to b, ends pulled back to the edge of each element. */
export function route(a: World, b: World, others: readonly World[]): World[] {
  const mx = (a.x + b.x) / 2
  const my = (a.y + b.y) / 2
  const straight = Math.abs(a.x - b.x) < 0.05 || Math.abs(a.y - b.y) < 0.05
  const ways: World[][] = straight
    ? [[a, b]]
    : // bends half way first: connectors fanning out of one element then share a trunk
      [
        [a, { x: mx, y: a.y }, { x: mx, y: b.y }, b],
        [a, { x: a.x, y: my }, { x: b.x, y: my }, b],
        [a, { x: b.x, y: a.y }, b],
        [a, { x: a.x, y: b.y }, b],
      ]
  if (straight) {
    // a lane one unit to the side, for when something sits between them
    const side = Math.abs(a.x - b.x) < 0.05 ? { x: 1, y: 0 } : { x: 0, y: 1 }
    ways.push([a, { x: a.x + side.x, y: a.y + side.y }, { x: b.x + side.x, y: b.y + side.y }, b])
  }
  let best = ways[0]
  let fewest = Infinity
  for (const w of ways) {
    const n = blocked(w, others)
    if (n < fewest) [best, fewest] = [w, n]
    if (n === 0) break
  }
  return trim(best.filter((p, i) => i === 0 || Math.hypot(p.x - best[i - 1].x, p.y - best[i - 1].y) > 1e-6))
}

function pull(from: World, to: World, d: number): World {
  const len = Math.hypot(to.x - from.x, to.y - from.y) || 1
  const k = Math.min(d, len / 2) / len
  return { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k }
}

function trim(path: World[]): World[] {
  const out = path.slice()
  out[0] = pull(path[0], path[1], CLEAR)
  out[out.length - 1] = pull(path[path.length - 1], path[path.length - 2], CLEAR)
  return out
}

/** The point a fraction t of the way along a path; packets ride connectors with it. */
export function along<T extends { x: number; y: number }>(path: readonly T[], t: number): { x: number; y: number } {
  const lens = path.slice(1).map((q, i) => Math.hypot(q.x - path[i].x, q.y - path[i].y))
  let left = Math.max(0, Math.min(1, t)) * lens.reduce((s, l) => s + l, 0)
  for (let i = 0; i < lens.length; i++) {
    if (left <= lens[i] || i === lens.length - 1) {
      const k = lens[i] ? Math.min(1, left / lens[i]) : 0
      return { x: path[i].x + (path[i + 1].x - path[i].x) * k, y: path[i].y + (path[i + 1].y - path[i].y) * k }
    }
    left -= lens[i]
  }
  return path[0]
}
