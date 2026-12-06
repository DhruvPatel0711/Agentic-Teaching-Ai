import { useMemo, useState } from 'react'
import { rate } from '../engine/format/format'
import { SimulationRunner } from '../engine/simulation/runner'
import type { Scene } from '../engine/schema/types.generated'
import { validateScene, type ValidationIssue } from '../engine/validate/validate'
import type { VariableStore } from '../engine/variables/store'
import { Controls } from './Controls'
import { useAnimationLoop, useVariable } from './hooks'
import { Inspector } from './Inspector'
import { MathBody } from './MathBody'
import { GraphBody } from './GraphBody'
import { SortBody } from './SortBody'
import { LessonBody } from './Lesson'
import { Chart, Gauge, MetricCard } from './Panels'
import { LAB_SCENES, type LabSceneName } from './scenes'
import { SceneView, type PacketSource } from './SceneView'

/** The visual lab: a scene file drives everything on this page. */
export function Lab({ name = 'queueing' }: { name?: LabSceneName }) {
  const STARTING_SOURCE = useMemo(() => JSON.stringify(LAB_SCENES[name].scene, null, 2), [name])
  const first = validateScene(LAB_SCENES[name].scene)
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
        <nav className="lab-tabs" aria-label="Scenes">
          {(Object.keys(LAB_SCENES) as LabSceneName[]).map((k) => (
            <a key={k} href={LAB_SCENES[k].href} aria-current={k === name ? 'page' : undefined} className={k === name ? 'current' : ''}>
              {LAB_SCENES[k].label}
            </a>
          ))}
        </nav>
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

export function LabBody({ scene, resumeKey, pointAt }: { scene: Scene; resumeKey?: string; pointAt?: { ids: string[]; n: number } | null }) {
  // A scene with lesson steps is played as a lesson; one with a simulation runs live.
  if (scene.timeline) return <LessonBody scene={scene} resumeKey={resumeKey} pointAt={pointAt} />
  if (scene.overlays?.sorts?.length) return <SortBody scene={scene} />
  if (scene.overlays?.graphs?.length) return <GraphBody scene={scene} />
  if (!scene.simulation && scene.overlays?.plots?.length) return <MathBody scene={scene} />
  return <SimulationBody scene={scene} />
}

function SimulationBody({ scene }: { scene: Scene }) {
  const [selected, setSelected] = useState<string | null>(null)
  const runner = useMemo(() => new SimulationRunner(scene), [scene])
  useAnimationLoop(runner)
  const packets: PacketSource = useMemo(
    () => ({
      subscribe: (send) =>
        runner.onEvents((events) => {
          const ids: string[] = []
          for (const ev of events) for (const r of scene.relations ?? []) if (r.flowOn === ev.kind) ids.push(r.id)
          if (ids.length > 0) send(ids)
        }),
    }),
    [runner, scene],
  )
  const o = scene.overlays ?? {}
  return (
    <div className="lab-grid">
      <section className="lab-main">
        <SceneView scene={scene} store={runner.store} packets={packets} selected={selected} onSelect={setSelected} />
        <Inspector scene={scene} store={runner.store} selected={selected} onClose={() => setSelected(null)} />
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
