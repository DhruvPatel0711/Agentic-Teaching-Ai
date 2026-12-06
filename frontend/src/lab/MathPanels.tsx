import katex from 'katex'
import 'katex/dist/katex.min.css'
import { useMemo, useState } from 'react'
import { compileCurve, fillTemplate, tableRows } from '../engine/math/curve'
import type { Scene } from '../engine/schema/types.generated'
import { formatValue } from '../engine/format/format'
import type { VariableStore } from '../engine/variables/store'
import { useStoreVersion, useVariable } from './hooks'

type Overlays = NonNullable<Scene['overlays']>

const fmt = (n: number | null) => (n === null ? '—' : String(Number(n.toFixed(3))))

/** An equation with its numbers filled in live, typeset with KaTeX. */
export function EquationView({ eq, store }: { eq: NonNullable<Overlays['equations']>[number]; store: VariableStore }) {
  useStoreVersion(store)
  const latex = fillTemplate(eq.template, (n) => store.get(n) ?? undefined)
  const html = useMemo(() => katex.renderToString(latex, { throwOnError: false, trust: false, displayMode: true }), [latex])
  return (
    <div className="equation">
      {eq.label && <div className="metric-label">{eq.label}</div>}
      {/* KaTeX output includes MathML, which screen readers read */}
      <div dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  )
}

export function ValueTable({ table, scene, store }: { table: NonNullable<Overlays['tables']>[number]; scene: Scene; store: VariableStore }) {
  useStoreVersion(store)
  const expression = scene.overlays?.plots?.flatMap((p) => p.curves).find((c) => c.id === table.curve)?.expression
  const curve = useMemo(() => (expression ? compileCurve(expression) : null), [expression])
  if (!curve) return null
  const rows = tableRows(curve, (n) => store.get(n) ?? undefined, table.xs)
  return (
    <table className="value-table">
      <caption>{table.title}</caption>
      <thead><tr><th scope="col">x</th><th scope="col">y</th></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.x}>
            <td>{fmt(r.x)}</td>
            <td>{r.y === null ? <span title="not defined here">undefined</span> : fmt(r.y)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** Sliders and number boxes straight on the variables (no clock to pause). */
export function StoreControls({ controls, store }: { controls: NonNullable<Overlays['controls']>; store: VariableStore }) {
  if (!controls.some((c) => c.kind === 'slider' || c.kind === 'number')) return null
  return (
    <div className="controls">
      {controls.filter((c) => c.kind === 'slider' || c.kind === 'number').map((c) => (
        <StoreControl key={c.id} control={c} store={store} />
      ))}
    </div>
  )
}

function StoreControl({ control, store }: { control: NonNullable<Overlays['controls']>[number]; store: VariableStore }) {
  const id = control.variableRef!
  const def = store.defs.get(id)
  const value = useVariable(store, id)
  const [refused, setRefused] = useState<string | null>(null)
  if (!def) return null
  const change = (raw: string) => {
    const r = store.set(id, raw, { paused: true })
    setRefused(r.ok ? null : r.message)
  }
  return (
    <div className="control">
      <label htmlFor={control.id}>
        {control.label}
        <span className="control-value">{typeof value === 'number' ? formatValue(value, def.type === 'integer' ? 'integer' : 'decimal', def.constraints?.step && def.constraints.step < 1 ? 1 : 0) : '—'}</span>
      </label>
      <input
        id={control.id}
        type={control.kind === 'slider' ? 'range' : 'number'}
        min={def.constraints?.min}
        max={def.constraints?.max}
        step={def.constraints?.step ?? 'any'}
        value={typeof value === 'number' ? value : ''}
        onChange={(e) => change(e.target.value)}
      />
      {(refused ?? def.description) && <p className={refused ? 'hint warn' : 'hint'}>{refused ?? def.description}</p>}
    </div>
  )
}
