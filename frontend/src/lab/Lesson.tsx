import { useEffect, useMemo, useState } from 'react'
import { LessonPlayer, visibleIds } from '../engine/lesson/lesson'
import type { Scene } from '../engine/schema/types.generated'
import { usePlayerState } from './hooks'
import { useNarration } from './narration'
import { Inspector } from './Inspector'
import { Chart, Gauge, MetricCard } from './Panels'
import { SceneView, type PacketSource } from './SceneView'

/** A lesson: the scene reveals itself step by step, with the narration beside it. */
export function LessonBody({ scene, pointAt, resumeKey }: { scene: Scene; pointAt?: { ids: string[]; n: number } | null; resumeKey?: string }) {
  const player = useMemo(() => new LessonPlayer(scene), [scene])
  const [selected, setSelected] = useState<string | null>(null)
  useEffect(() => {
    if (pointAt) player.point(pointAt.ids)
  }, [player, pointAt])
  const state = usePlayerState(player)
  // Reopening a conversation continues the lesson at the step the learner reached.
  useEffect(() => {
    const saved = resumeKey ? Number(localStorage.getItem(resumeKey)) : 0
    if (saved > 0) player.goTo(saved)
  }, [player, resumeKey])
  useEffect(() => {
    if (resumeKey && state.index > 0) localStorage.setItem(resumeKey, String(state.index))
  }, [resumeKey, state.index])
  const visible = visibleIds(scene, state)
  const voice = useNarration(state.narration)
  const packets: PacketSource = useMemo(
    () => ({
      subscribe: (send) =>
        player.onFlow((flows) => send(flows.flatMap((f) => Array.from({ length: f.count }, () => f.connector)))),
    }),
    [player],
  )

  // Left and right arrow keys move through the steps (unless the learner is typing).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (e.key === 'ArrowRight') player.next()
      if (e.key === 'ArrowLeft') player.back()
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [player])

  const o = scene.overlays ?? {}
  const on = (id: string) => visible === null || visible.has(id)
  return (
    <div className="lab-grid">
      <section className="lab-main">
        <SceneView scene={scene} store={player.store} packets={packets} visible={visible} highlight={state.highlight} selected={selected} onSelect={setSelected} />
        <Inspector scene={scene} store={player.store} selected={visible && selected && !visible.has(selected) ? null : selected} onClose={() => setSelected(null)} />
        {o.charts?.filter((c) => on(c.id)).map((c) => <Chart key={c.id} chart={c} store={player.store} />)}
      </section>

      <aside className="lab-side">
        <section className="narration" aria-label="Lesson">
          <p className="step-count">
            Step {state.index + 1} of {state.total}
            {state.title ? ` · ${state.title}` : ''}
          </p>
          <p className="narration-text" aria-live="polite">{state.narration}</p>
          <div className="actions" role="group" aria-label="Lesson steps">
            <button type="button" onClick={() => player.back()} disabled={state.atStart}>← Back</button>
            <button type="button" className="primary" onClick={() => player.next()} disabled={state.atEnd}>Next →</button>
            <button type="button" className="secondary" onClick={() => player.replay()}>Replay step</button>
          </div>
          <div className="dots" role="group" aria-label="Go to a step">
            {Array.from({ length: state.total }, (_, i) => (
              <button
                key={i}
                type="button"
                className={i === state.index ? 'dot current' : i < state.index ? 'dot done' : 'dot'}
                aria-label={`Go to step ${i + 1}`}
                aria-current={i === state.index ? 'step' : undefined}
                onClick={() => player.goTo(i)}
              />
            ))}
          </div>
          {voice.supported && (
            <div className="read-aloud">
              <label>
                <input type="checkbox" checked={voice.enabled} onChange={(e) => voice.setEnabled(e.target.checked)} /> Read each step aloud
              </label>
              {!voice.enabled && <button type="button" className="secondary" onClick={voice.speak}>Read this step</button>}
              {voice.speaking && <button type="button" className="secondary" onClick={voice.stop}>Stop</button>}
            </div>
          )}
          <p className="hint">Tip: the left and right arrow keys also change step.</p>
        </section>

        <div className="metrics">
          {o.metricCards?.filter((m) => on(m.id)).map((m) => <MetricCard key={m.id} card={m} store={player.store} />)}
        </div>
        <div className="gauges">
          {o.gauges?.filter((g) => on(g.id)).map((g) => <Gauge key={g.id} gauge={g} store={player.store} />)}
        </div>
      </aside>
    </div>
  )
}
