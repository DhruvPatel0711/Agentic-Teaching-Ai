import { useMemo, useState } from 'react'
import queueing from '../fixtures/scenes/queueing-poc.json'
import { rate } from '../engine/format/format'
import { SimulationRunner } from '../engine/simulation/runner'
import type { Scene } from '../engine/schema/types.generated'
import { validateScene, type ValidationIssue } from '../engine/validate/validate'
import type { VariableStore } from '../engine/variables/store'
import { Controls } from './Controls'
import { useAnimationLoop, useVariable } from './hooks'
import { Chart, Gauge, MetricCard } from './Panels'
import { SceneView } from './SceneView'

const STARTING_SOURCE = JSON.stringify(queueing, null, 2)

/** The visual lab: a scene file drives everything on this page. */
export function Lab() {
  const first = validateScene(queueing)
  const [scene, setScene] = useState<Scene>(() => {
    if (!first.ok) throw new Error('The built-in scene is invalid: ' + JSON.stringify(first.issues))
    return first.scene
  })
  const [source, setSource] = useState(STARTING_SOURCE)
  const [issues, setIssues] = useState<ValidationIssue[]>(first.issues)
  const [applied, setApplied] = useState<'none' | 'ok' | 'rejected'>('none')

  const apply = () => {
    const result = validateScene(source)
    setIssues(result.issues)
    if (result.ok) {
      setScene(result.scene)
      setApplied('ok')
    } else {
      setApplied('rejected') // keep showing the last good scene
    }
  }

  return (
    <div className="lab">
      <header>
        <a href="#/" className="back">← Back to chat</a>
        <h1>{scene.metadata.title}</h1>
        {scene.metadata.objectives && (
          <ul className="objectives">
            {scene.metadata.objectives.map((o) => (
              <li key={o}>{o}</li>
            ))}
          </ul>
        )}
      </header>

      <LabBody scene={scene} />

      <details className="editor">
        <summary>Scene file: edit it and apply</summary>
        <p className="hint">
          Everything above is drawn from this JSON. Break something and the checker will say where.
          A rejected scene never replaces the one on screen.
        </p>
        <textarea value={source} onChange={(e) => setSource(e.target.value)} spellCheck={false} rows={18} aria-label="Scene JSON" />
        <div className="editor-actions">
          <button type="button" onClick={apply}>Check and apply</button>
          <button type="button" className="secondary" onClick={() => { setSource(STARTING_SOURCE); setIssues([]); setApplied('none') }}>
            Restore original
          </button>
          {applied === 'ok' && <span className="ok-note">Applied.</span>}
          {applied === 'rejected' && <span className="warn-note">Rejected: fix the errors below.</span>}
        </div>
        <ul className="issues" aria-label="Checker results">
          {issues.map((i, n) => (
            <li key={n} className={i.severity}>
              <code>{i.code}</code> <span className="path">{i.path}</span>
              <div>{i.message}</div>
              {i.suggestion && <div className="hint">{i.suggestion}</div>}
            </li>
          ))}
          {issues.length === 0 && applied !== 'none' && <li className="ok">No problems found.</li>}
        </ul>
      </details>
    </div>
  )
}

function LabBody({ scene }: { scene: Scene }) {
  const runner = useMemo(() => new SimulationRunner(scene), [scene])
  useAnimationLoop(runner)
  const o = scene.overlays ?? {}
  return (
    <div className="lab-grid">
      <section className="lab-main">
        <SceneView scene={scene} runner={runner} />
        {o.charts?.map((c) => <Chart key={c.id} chart={c} store={runner.store} />)}
      </section>
      <aside className="lab-side">
        <Controls controls={o.controls ?? []} scene={scene} runner={runner} />
        <div className="metrics">
          {o.metricCards?.map((m) => <MetricCard key={m.id} card={m} store={runner.store} />)}
        </div>
        <div className="gauges">
          {o.gauges?.map((g) => <Gauge key={g.id} gauge={g} store={runner.store} />)}
        </div>
      </aside>
      <Announcer scene={scene} store={runner.store} />
    </div>
  )
}

/** Tells screen readers when a status changes (for example the server becomes saturated). */
function Announcer({ scene, store }: { scene: Scene; store: VariableStore }) {
  const first = scene.overlays?.statuses?.[0]
  const value = useVariable(store, first?.variableRef)
  const r = first ? rate(value, first.thresholds) : null
  const target = scene.elements.find((e) => e.id === first?.target)
  return (
    <div className="sr-only" aria-live="polite" role="status">
      {r && target ? `${target.label}: ${r.label}` : ''}
    </div>
  )
}
