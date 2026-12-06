import { useMemo } from 'react'
import type { Scene } from '../engine/schema/types.generated'
import { VariableStore } from '../engine/variables/store'
import { Gauge, MetricCard } from './Panels'
import { EquationView, StoreControls, ValueTable } from './MathPanels'
import { Plot } from './Plot'

/** A scene of functions: sliders and draggable points change the numbers; plot, equation and table follow. */
export function MathBody({ scene }: { scene: Scene }) {
  const store = useMemo(() => new VariableStore(scene.variables), [scene])
  const o = scene.overlays ?? {}
  return (
    <div className="lab-grid">
      <section className="lab-main">
        {o.plots?.map((p) => <Plot key={p.id} plot={p} store={store} />)}
        {o.tables?.map((t) => <ValueTable key={t.id} table={t} scene={scene} store={store} />)}
      </section>
      <aside className="lab-side">
        {o.equations?.map((e) => <EquationView key={e.id} eq={e} store={store} />)}
        <StoreControls controls={o.controls ?? []} store={store} />
        <div className="metrics">
          {o.metricCards?.map((m) => <MetricCard key={m.id} card={m} store={store} />)}
        </div>
        <div className="gauges">
          {o.gauges?.map((g) => <Gauge key={g.id} gauge={g} store={store} />)}
        </div>
      </aside>
    </div>
  )
}
