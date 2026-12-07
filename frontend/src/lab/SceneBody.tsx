// One body for every scene. It builds one variable store and starts whatever drivers the scene
// asks for (lesson steps, a queue simulation, a trace model), then draws every panel the scene
// contains. A scene can mix them: an array next to a plot, a lesson with an algorithm in it.
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Algorithm } from '../engine/algorithms/sort'
import { LessonPlayer, visibleIds } from '../engine/lesson/lesson'
import { SimulationRunner } from '../engine/simulation/runner'
import type { DetourStep } from '../chat/socket'
import type { Scene } from '../engine/schema/types.generated'
import { TracePlayer } from '../engine/trace/trace'
import { VariableStore } from '../engine/variables/store'
import { rate } from '../engine/format/format'
import { Controls } from './Controls'
import { useAnimationLoop, usePlayerState, useTraceState, useVariable } from './hooks'
import { Inspector } from './Inspector'
import { LessonLayout } from './LessonLayout'
import { Hud, Legend } from './Player'
import { EquationView, StoreControls, ValueTable } from './MathPanels'
import { Chart, Gauge, MetricCard } from './Panels'
import { Plot } from './Plot'
import { SceneView, type PacketSource } from './SceneView'
import { ArrayPanel, CodePanelView, GraphView, ListPanelView, TraceControls, TraceNote } from './TracePanels'
import { WorkChart } from './WorkChart'

export interface SceneBodyProps {
  scene: Scene
  resumeKey?: string
  pointAt?: { ids: string[]; n: number } | null
  /** Extra steps to add after the current one; `n` changes with every request. */
  detour?: { steps: DetourStep[]; n: number } | null
  /** Called with the lesson as it is after a detour was added, so it can be kept. */
  onLessonChange?: (scene: Scene) => void
  /** False while the scene is off screen (on a board): narration, playback and simulations pause. */
  active?: boolean
}

export function SceneBody({ scene, resumeKey, pointAt, detour, onLessonChange, active = true }: SceneBodyProps) {
  const store = useMemo(() => new VariableStore(scene.variables), [scene])
  const lesson = useMemo(() => (scene.timeline ? new LessonPlayer(scene, store) : null), [scene, store])
  const runner = useMemo(() => (scene.simulation ? new SimulationRunner(scene, 50, store) : null), [scene, store])
  const trace = useMemo(() => (scene.trace ? new TracePlayer(scene, store) : null), [scene, store])
  return <Composed scene={scene} store={store} lesson={lesson} runner={runner} trace={trace} resumeKey={resumeKey} pointAt={pointAt} detour={detour} onLessonChange={onLessonChange} active={active} />
}

function Composed({ scene, store, lesson, runner, trace, resumeKey, pointAt, detour, onLessonChange, active = true }: SceneBodyProps & { store: VariableStore; lesson: LessonPlayer | null; runner: SimulationRunner | null; trace: TracePlayer | null }) {
  const [selected, setSelected] = useState<string | null>(null)
  const o = scene.overlays ?? {}

  const lessonState = usePlayerState(lesson)
  const traceState = useTraceState(trace)
  useAnimationLoop({ tick: (s) => { runner?.tick(s); trace?.tick(s) } })
  useEffect(() => { if (!active) runner?.pause() }, [active, runner]) // nothing runs where no one can see it

  useEffect(() => {
    if (pointAt && lesson) lesson.point(pointAt.ids)
  }, [pointAt, lesson])

  // A question asked about the lesson can add steps to it.
  const lastDetour = useRef(detour?.n ?? 0) // a detour already applied before this lesson appeared is not replayed
  useEffect(() => {
    if (!detour || !lesson || detour.n === lastDetour.current) return
    lastDetour.current = detour.n
    lesson.insert(detour.steps)
    onLessonChange?.(lesson.scene)
  }, [detour, lesson, onLessonChange])

  // Left and right arrows move through the lesson steps, or else through the trace.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (lesson || !trace) return // a lesson handles its own keys (see LessonLayout)
      if (e.key === 'ArrowRight') trace.next()
      if (e.key === 'ArrowLeft') trace.back()
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [lesson, trace])

  const packets: PacketSource = useMemo(
    () => ({
      subscribe: (send) => {
        const offs = [
          lesson?.onFlow((flows) => send(flows.flatMap((f) => Array.from({ length: f.count }, () => f.connector)))),
          runner?.onEvents((events) => {
            const ids: string[] = []
            for (const ev of events) for (const r of scene.relations ?? []) if (r.flowOn === ev.kind) ids.push(r.id)
            if (ids.length > 0) send(ids)
          }),
        ]
        return () => offs.forEach((off) => off?.())
      },
    }),
    [lesson, runner, scene],
  )

  const visible = lessonState ? visibleIds(scene, lessonState) : null
  const on = (id: string) => visible === null || visible.has(id)
  const graphPanel = o.graphs?.find((g) => g.id === trace?.getState().spec.graph) ?? o.graphs?.[0]
  const treeWalk = !!traceState && ['preorder', 'inorder', 'postorder'].includes(traceState.spec.algorithm)
  const hasStage = scene.elements.length > 0

  const mainPanels = (
    <>
      {o.plots?.filter((p) => on(p.id)).map((p) => <Plot key={p.id} plot={p} store={store} />)}
      {traceState && o.arrays?.filter((a) => on(a.id)).map((a) => <ArrayPanel key={a.id} panel={a} state={traceState} />)}
      {traceState && graphPanel && on(graphPanel.id) && <GraphView panel={graphPanel} state={traceState} tree={treeWalk} />}
      {trace && traceState && (o.arrays?.some((a) => on(a.id)) || (graphPanel && on(graphPanel.id))) && <TraceNote player={trace} state={traceState} />}
      {traceState && o.workCharts?.filter((w) => on(w.id)).map((w) => <WorkChart key={w.id} selected={traceState.spec.algorithm as Algorithm} />)}
      {o.tables?.filter((t) => on(t.id)).map((t) => <ValueTable key={t.id} table={t} scene={scene} store={store} />)}
      {o.charts?.filter((c) => on(c.id)).map((c) => <Chart key={c.id} chart={c} store={store} />)}
    </>
  )
  const panelCards = (o.metricCards ?? []).filter((m) => m.placement !== 'hud' && on(m.id))
  const sidePanels = (
    <>
      {runner && <Controls controls={o.controls ?? []} scene={scene} runner={runner} />}
      {trace && traceState && <TraceControls player={trace} state={traceState} scene={scene} />}
      {!runner && <StoreControls controls={o.controls ?? []} store={store} />}
      {o.equations?.filter((e) => on(e.id)).map((e) => <EquationView key={e.id} eq={e} store={store} />)}
      <div className="metrics">{panelCards.map((m) => <MetricCard key={m.id} card={m} store={store} />)}</div>
      <div className="gauges">{o.gauges?.filter((g) => on(g.id)).map((g) => <Gauge key={g.id} gauge={g} store={store} />)}</div>
      {traceState && o.lists?.filter((l) => on(l.id)).map((l) => <ListPanelView key={l.id} panel={l} state={traceState} />)}
      {traceState && o.codes?.filter((c) => on(c.id)).map((c) => <CodePanelView key={c.id} panel={c} state={traceState} />)}
    </>
  )

  if (lesson && lessonState) {
    return (
      <>
        <LessonLayout scene={scene} store={store} lesson={lesson} state={lessonState} packets={packets} visible={visible} selected={selected} onSelect={setSelected} hasStage={hasStage} mainPanels={mainPanels} sidePanels={sidePanels} resumeKey={resumeKey} active={active} />
        {runner && <Announcer scene={scene} store={store} />}
      </>
    )
  }

  return (
    <div className="lab-grid">
      <section className="lab-main">
        {hasStage && (
          <>
            <SceneView scene={scene} store={store} packets={packets} visible={visible} highlight={null} selected={selected} onSelect={setSelected}>
              <Hud scene={scene} store={store} on={on} />
              <Legend scene={scene} />
            </SceneView>
            <Inspector scene={scene} store={store} selected={selected} onClose={() => setSelected(null)} />
          </>
        )}
        {mainPanels}
      </section>
      <aside className="lab-side">{sidePanels}</aside>
      {runner && <Announcer scene={scene} store={store} />}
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
