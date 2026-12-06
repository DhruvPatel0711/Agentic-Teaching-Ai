import { useState } from 'react'
import type { SimulationRunner } from '../engine/simulation/runner'
import type { Scene } from '../engine/schema/types.generated'
import { formatValue } from '../engine/format/format'
import { useRunnerState, useVariable } from './hooks'

type Control = NonNullable<NonNullable<Scene['overlays']>['controls']>[number]

/** The learner's controls. They only ever ask the runner to change a variable or the clock. */
export function Controls({ controls, scene, runner }: { controls: Control[]; scene: Scene; runner: SimulationRunner }) {
  const state = useRunnerState(runner)
  const actions = controls.filter((c) => c.kind === 'action')
  const others = controls.filter((c) => c.kind !== 'action' && c.kind !== 'point')
  return (
    <div className="controls">
      {actions.length > 0 && (
        <div className="actions" role="group" aria-label="Simulation">
          {actions.map((c) => (
            <button
              key={c.id}
              type="button"
              disabled={(c.action === 'start' && state.running) || (c.action === 'pause' && !state.running)}
              onClick={() => ({ start: () => runner.start(), pause: () => runner.pause(), step: () => runner.step(), reset: () => runner.reset() })[c.action!]()}
            >
              {c.label}
            </button>
          ))}
          <label className="speed">
            Speed
            <select value={state.speed} onChange={(e) => runner.setSpeed(Number(e.target.value))}>
              {[0.5, 1, 2, 5, 10].map((s) => (
                <option key={s} value={s}>{s}×</option>
              ))}
            </select>
          </label>
        </div>
      )}
      <p className="clock" aria-live="off">
        {state.running ? 'Running' : 'Paused'} · {state.seconds.toFixed(1)} s
      </p>
      {state.reached > 0 && (
        <div className="control">
          <label htmlFor="replay">
            Replay
            <span className="control-value">{state.seconds.toFixed(1)} s</span>
          </label>
          <input
            id="replay"
            type="range"
            min={0}
            max={state.reached}
            step={1}
            value={state.steps}
            aria-valuetext={`${state.seconds.toFixed(1)} seconds of ${(state.reached * (scene.simulation?.stepSeconds ?? 0.1)).toFixed(1)}`}
            onChange={(e) => runner.seekTo(Number(e.target.value))}
          />
          <p className="hint">Drag to go back in time. Pressing Start continues from there.</p>
        </div>
      )}
      {others.map((c) =>
        c.kind === 'scenario' ? (
          <ScenarioSelect key={c.id} control={c} scene={scene} runner={runner} />
        ) : (
          <ValueControl key={c.id} control={c} runner={runner} />
        ),
      )}
    </div>
  )
}

function ScenarioSelect({ control, scene, runner }: { control: Control; scene: Scene; runner: SimulationRunner }) {
  const { scenarioId } = useRunnerState(runner)
  const current = scene.scenarios?.find((s) => s.id === scenarioId)
  return (
    <div className="control">
      <label htmlFor={control.id}>{control.label}</label>
      <select id={control.id} value={scenarioId ?? ''} onChange={(e) => runner.applyScenario(e.target.value)}>
        <option value="" disabled>Custom</option>
        {scene.scenarios?.map((s) => (
          <option key={s.id} value={s.id}>{s.label}</option>
        ))}
      </select>
      {current?.description && <p className="hint">{current.description}</p>}
    </div>
  )
}

function ValueControl({ control, runner }: { control: Control; runner: SimulationRunner }) {
  const { store } = runner
  const state = useRunnerState(runner)
  const id = control.variableRef!
  const def = store.defs.get(id)
  const value = useVariable(store, id)
  const [refused, setRefused] = useState<string | null>(null)
  if (!def) return null
  const locked = def.mutable === 'paused' && state.running
  const shown = typeof value === 'boolean' ? value : formatValue(value, def.type === 'integer' ? 'integer' : 'decimal', def.constraints?.step && def.constraints.step < 1 ? 1 : 0)
  const change = (raw: unknown) => {
    const result = runner.setInput(id, raw)
    setRefused(result.ok ? null : result.message)
  }
  const hint = locked ? 'Pause to change this.' : (refused ?? def.description)

  return (
    <div className="control">
      <label htmlFor={control.id}>
        {control.label}
        <span className="control-value">
          {typeof shown === 'boolean' ? (shown ? 'on' : 'off') : shown}
          {def.unit ? ` ${def.unit}` : ''}
        </span>
      </label>
      {control.kind === 'slider' && (
        <input
          id={control.id}
          type="range"
          min={def.constraints?.min}
          max={def.constraints?.max}
          step={def.constraints?.step ?? 'any'}
          value={typeof value === 'number' ? value : (def.constraints?.min ?? 0)}
          disabled={locked}
          onChange={(e) => change(e.target.value)}
        />
      )}
      {control.kind === 'number' && (
        <input
          id={control.id}
          type="number"
          min={def.constraints?.min}
          max={def.constraints?.max}
          step={def.constraints?.step}
          value={typeof value === 'number' ? value : ''}
          disabled={locked}
          onChange={(e) => change(e.target.value)}
        />
      )}
      {control.kind === 'choice' && (
        <select id={control.id} value={String(value)} disabled={locked} onChange={(e) => change(e.target.value)}>
          {control.options?.map((o) => <option key={o.label} value={String(o.value)}>{o.label}</option>)}
        </select>
      )}
      {control.kind === 'toggle' && (
        <input id={control.id} type="checkbox" checked={value === true} disabled={locked} onChange={(e) => change(e.target.checked)} />
      )}
      {hint && <p className={refused || locked ? 'hint warn' : 'hint'}>{hint}</p>}
    </div>
  )
}
