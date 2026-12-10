// Geometry for the turnable stage. Pure, so it can be tested without a browser.
import { turn, type View } from '../engine/projection/projection'

export type Pt = readonly [number, number]

const CELL = 0.5

/**
 * The ground outline of a zone that hugs its members: a box of grid cells around each one (reaching
 * further towards the viewer, where its name is drawn), joined to each other member by an L-shaped
 * corridor whenever no other element is near it. Never covers a non-member. One ring per separate island.
 */
export function zoneOutline(members: readonly Pt[], others: readonly Pt[]): Pt[][] {
  const cells = new Set<string>()
  const fill = (x0: number, y0: number, x1: number, y1: number) => {
    for (let i = Math.round(x0 / CELL); i < Math.round(x1 / CELL); i++) for (let j = Math.round(y0 / CELL); j < Math.round(y1 / CELL); j++) cells.add(`${i},${j}`)
  }
  const box = ([x, y]: Pt) => [x - 1, y - 1, x + 1.5, y + 1.5] as const
  for (const m of members) fill(...box(m))
  // two members are joined by an L-shaped corridor as wide as their boxes (across, then down, or the
  // other way round), drawn only when no other element is close to it
  // two units: another part's box reaches 1.5 from its centre, and a corridor must not cut into it
  const near = ([x, y]: Pt, b: readonly number[]) => x > b[0] - 2 && x < b[2] + 2 && y > b[1] - 2 && y < b[3] + 2
  const span = (p: number, q: number, lo: number, hi: number) => [Math.min(p, q) + lo, Math.max(p, q) + hi] as const
  for (const a of members)
    for (const b of members) {
      if (a === b) continue
      const legs = (first: Pt, second: Pt) => {
        const [x0, x1] = span(first[0], second[0], -1, 1.5)
        const [y0, y1] = span(first[1], second[1], -1, 1.5)
        return [
          [x0, first[1] - 1, x1, first[1] + 1.5], // along x at the first member's row
          [second[0] - 1, y0, second[0] + 1.5, y1], // along y at the second member's column
        ]
      }
      const way = [legs(a, b), legs(b, a)].find((ls) => ls.every((l) => !others.some((o) => near(o, l))))
      if (way) for (const l of way) fill(l[0], l[1], l[2], l[3])
    }
  // every cell side with no cell beyond it is a boundary edge; walk them into rings
  const next = new Map<string, Pt>()
  const key = (p: Pt) => `${p[0]},${p[1]}`
  for (const c of cells) {
    const [i, j] = c.split(',').map(Number)
    const corners: Pt[] = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]]
    const beyond = [`${i},${j - 1}`, `${i + 1},${j}`, `${i},${j + 1}`, `${i - 1},${j}`]
    beyond.forEach((n, k) => {
      if (!cells.has(n)) next.set(key(corners[k]), corners[(k + 1) % 4])
    })
  }
  const rings: Pt[][] = []
  while (next.size) {
    const [startKey, first] = next.entries().next().value!
    next.delete(startKey)
    const ring: Pt[] = [startKey.split(',').map(Number) as unknown as Pt]
    let at = first
    while (key(at) !== startKey) {
      ring.push(at)
      const to = next.get(key(at))
      if (!to) break
      next.delete(key(at))
      at = to
    }
    // keep only the corners, in world units
    const corners = ring.filter((p, k) => {
      const a = ring[(k + ring.length - 1) % ring.length]
      const b = ring[(k + 1) % ring.length]
      return (p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0]) !== 0
    })
    rings.push(corners.map(([i, j]) => [i * CELL, j * CELL] as Pt))
  }
  return rings
}

const SIDES = [
  { n: [0, -1], from: [-1, -1], to: [1, -1] },
  { n: [1, 0], from: [1, -1], to: [1, 1] },
  { n: [0, 1], from: [1, 1], to: [-1, 1] },
  { n: [-1, 0], from: [-1, 1], to: [-1, -1] },
] as const

/**
 * Which sides of an upright box the viewer sees after the scene is turned, and which of the two
 * screen sides each one is (for shading). Always two of the four, as for any box seen from outside.
 */
export function visibleSides(view: View, half: number, halfDepth = half): { from: Pt; to: Pt; shade: 'left' | 'right' }[] {
  const out: { from: Pt; to: Pt; shade: 'left' | 'right' }[] = []
  for (const s of SIDES) {
    const rot = turn(s.n[0], s.n[1], { ...view, pivot: { x: 0, y: 0 } })
    if (rot.x + rot.y > 1e-9) {
      out.push({
        from: [s.from[0] * half, s.from[1] * halfDepth],
        to: [s.to[0] * half, s.to[1] * halfDepth],
        shade: rot.x > rot.y ? 'right' : 'left',
      })
    }
  }
  return out
}

/** Rough text width for a label in a small font, so cards and chips can be sized without measuring. */
export const textWidth = (text: string, px = 12) => Math.ceil(text.length * px * 0.56)

/** An element's name in one line, or two when it is too wide for the space between parts. */
export function nameLines(name: string, px = 12.5, max = 190): string[] {
  if (textWidth(name, px) <= max || !name.includes(' ')) return [name]
  const mid = name.length / 2
  let cut = -1
  for (let i = 0; i < name.length; i++) if (name[i] === ' ' && (cut < 0 || Math.abs(i - mid) < Math.abs(cut - mid))) cut = i
  return [name.slice(0, cut), name.slice(cut + 1)]
}

/** The size of the pill an element's name sits in. */
export function namePill(name: string): { w: number; h: number; lines: string[] } {
  const lines = nameLines(name)
  return { lines, w: Math.max(...lines.map((l) => textWidth(l, 12.5))) + 16, h: 22 + 15 * (lines.length - 1) }
}

/** Width and height of a note card for its content. */
export function cardSize(title: string | undefined, lines: readonly string[]): { w: number; h: number } {
  const widest = Math.max(textWidth(title ?? '', 12) + 4, ...lines.map((l) => textWidth(l, 11)))
  return { w: Math.max(96, widest + 20), h: 14 + (title ? 18 : 0) + lines.length * 15 }
}
