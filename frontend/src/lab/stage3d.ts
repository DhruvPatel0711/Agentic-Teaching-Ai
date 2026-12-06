// Geometry for the turnable stage. Pure, so it can be tested without a browser.
import { turn, type View } from '../engine/projection/projection'

export type Pt = readonly [number, number]

/** Convex hull (monotone chain), counter-clockwise; used for the dashed ground region of a zone. */
export function hull(points: readonly Pt[]): Pt[] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  if (p.length < 3) return p
  const cross = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const half = (list: Pt[]) => {
    const out: Pt[] = []
    for (const q of list) {
      while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], q) <= 0) out.pop()
      out.push(q)
    }
    out.pop()
    return out
  }
  return [...half(p), ...half([...p].reverse())]
}

/** The ground footprint of some elements, grown by a margin: corners of a square around each one. */
export function footprint(centres: readonly Pt[], margin: number): Pt[] {
  return hull(centres.flatMap(([x, y]) => [[x - margin, y - margin], [x + margin, y - margin], [x + margin, y + margin], [x - margin, y + margin]] as Pt[]))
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

/** Width and height of a note card for its content. */
export function cardSize(title: string | undefined, lines: readonly string[]): { w: number; h: number } {
  const widest = Math.max(textWidth(title ?? '', 12) + 4, ...lines.map((l) => textWidth(l, 11)))
  return { w: Math.max(96, widest + 20), h: 14 + (title ? 18 : 0) + lines.length * 15 }
}
