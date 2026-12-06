// Mathematics kit: turning a formula in x into points to draw, rows for a table, and live LaTeX.
// Unavailable values (divide by zero, ln of a negative, ...) are null and are never drawn as 0.
import { evaluate, parse, type Node, type Value } from '../expr/expr'

export type Getter = (name: string) => Value | undefined
export type Pt = readonly [x: number, y: number]

export interface Curve {
  at(x: number, get: Getter): number | null
}

export function compileCurve(expression: string): Curve {
  const tree: Node = parse(expression)
  return {
    at(x, get) {
      const v = evaluate(tree, (n) => (n === 'x' ? x : get(n)))
      return typeof v === 'number' ? v : null
    },
  }
}

export interface View {
  xMin: number
  xMax: number
  yMin: number
  yMax: number
}

/**
 * Samples a curve across the view and splits it where it cannot be drawn as one line: where the
 * value is unavailable, and where it jumps across the whole view (an asymptote such as tan or 1/x).
 */
export function sampleCurve(curve: Curve, get: Getter, view: View, samples = 400): Pt[][] {
  const range = view.yMax - view.yMin
  const limit = range * 20 // keep far-off values from making huge coordinates
  const parts: Pt[][] = []
  let run: Pt[] = []
  let prev: number | null = null
  const flush = () => {
    if (run.length > 1) parts.push(run)
    run = []
  }
  for (let i = 0; i <= samples; i++) {
    const x = view.xMin + ((view.xMax - view.xMin) * i) / samples
    const y = curve.at(x, get)
    if (y === null) {
      flush()
      prev = null
      continue
    }
    if (prev !== null && Math.abs(y - prev) > range * 2 && Math.sign(y) !== Math.sign(prev)) flush() // asymptote
    run.push([x, Math.max(-limit, Math.min(limit, y))])
    prev = y
  }
  flush()
  return parts
}

/** Rows for a value table; y is null where the curve is not defined. */
export function tableRows(curve: Curve, get: Getter, xs: readonly number[]): { x: number; y: number | null }[] {
  return xs.map((x) => ({ x, y: curve.at(x, get) }))
}

const trim = (n: number) => String(Number(n.toFixed(3)))

/**
 * Fills {name} placeholders of a LaTeX template with live values. Signs are folded in
 * ("+ {b}x" with b = -2 becomes "- 2x"), a coefficient of 1 is dropped, and an unavailable
 * value shows as "?".
 */
export function fillTemplate(template: string, get: Getter): string {
  return template.replace(/(?:([+-])\s*)?\{([A-Za-z][A-Za-z0-9_]*)\}(?=([A-Za-z\\^]?))/g, (_all, sign: string | undefined, name: string, after: string) => {
    const v = get(name)
    if (typeof v !== 'number' || !Number.isFinite(v)) return `${sign ? sign + ' ' : ''}?`
    const negative = v < 0
    const mag = Math.abs(v)
    const body = mag === 1 && after ? '' : trim(mag)
    if (sign) {
      const flipped = (sign === '-') !== negative // true means the term is subtracted
      return `${flipped ? '-' : '+'} ${body}`
    }
    return `${negative ? '-' : ''}${body}`
  })
}
