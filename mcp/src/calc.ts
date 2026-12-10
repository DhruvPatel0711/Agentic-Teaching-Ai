// Exact results from a scene's formulas, worked out on the server with the app's own engine, so a
// chat that cannot show sliders (a terminal, a plain chat, a screen reader) still gets the numbers,
// and they are the same numbers the calculator shows. The model never does the arithmetic.
import { formatValue } from '../../frontend/src/engine/format/format'
import { compileCurve, tableRows } from '../../frontend/src/engine/math/curve'
import type { Scene } from '../../frontend/src/engine/schema/types.generated'
import { VariableStore } from '../../frontend/src/engine/variables/store'

export type Results = { inputs: string[]; results: string[]; table: string[]; refused: string[] }

/** A scene with result cards worked out at its starting values, or at the inputs given. */
export function results(scene: Scene, inputs: Record<string, number> = {}): Results {
  const store = new VariableStore(scene.variables ?? [])
  const refused: string[] = []
  for (const [id, value] of Object.entries(inputs)) {
    const r = store.set(id, value, { paused: true })
    if (!r.ok) refused.push(r.message)
  }
  const unitOf = (id: string) => scene.variables?.find((v) => v.id === id)?.unit
  const shown = (id: string) => {
    const v = store.get(id)
    const unit = unitOf(id)
    return `${typeof v === 'number' ? formatValue(v, Number.isInteger(v) ? 'integer' : 'decimal', 2) : String(v)}${unit ? ` ${unit}` : ''}`
  }
  const o = scene.overlays ?? {}
  const inputIds = (scene.variables ?? []).filter((v) => v.role === 'input').map((v) => v.id)
  const cards = (o.metricCards ?? []).map((c) => {
    const v = store.get(c.variableRef)
    return `${c.label}: ${formatValue(v, c.format, c.precision, c.currency)}`
  })
  const table: string[] = []
  const t = o.tables?.[0]
  const curve = t && o.plots?.flatMap((p) => p.curves).find((c) => c.id === t.curve)
  if (t && curve) {
    const rows = tableRows(compileCurve(curve.expression), (n) => store.get(n) ?? undefined, t.xs)
    table.push(`${t.xLabel ?? 'x'} | ${curve.label ?? 'y'}`)
    for (const r of rows) if (r.y !== null) table.push(`${r.x} | ${t.format ? formatValue(r.y, t.format, t.precision ?? 2, t.currency) : formatValue(r.y, 'decimal', 2)}`)
  }
  return { inputs: inputIds.map((id) => `${id} = ${shown(id)}`), results: cards, table, refused }
}

/** The results as a few plain lines for the model to pass on. */
export function resultsText(r: Results): string {
  if (!r.results.length) return ''
  const lines = [`With ${r.inputs.join(', ')}:`, ...r.results.map((x) => `- ${x}`)]
  if (r.table.length > 1) lines.push('', ...r.table)
  if (r.refused.length) lines.push('', `Not used: ${r.refused.join(' ')}`)
  return lines.join('\n')
}
