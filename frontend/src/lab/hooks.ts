import { useEffect, useState, useSyncExternalStore } from 'react'
import type { LessonPlayer, PlayerState } from '../engine/lesson/lesson'
import type { SimulationRunner, RunnerState } from '../engine/simulation/runner'
import type { Value, VariableStore } from '../engine/variables/store'

/** One variable's current value. Re-renders only when that variable changes. */
export function useVariable(store: VariableStore, id: string | undefined): Value {
  return useSyncExternalStore(
    (fn) => (id ? store.subscribe(id, fn) : () => {}),
    () => (id ? store.get(id) : null),
  )
}

/** A number written in the scene either directly or as the id of a variable. */
export function useNumber(store: VariableStore, value: number | string | undefined): number | null {
  const v = useVariable(store, typeof value === 'string' ? value : undefined)
  if (typeof value === 'number') return value
  return typeof v === 'number' ? v : null
}

/** Changes whenever anything in the store changes; for views that read a whole history. */
export function useStoreVersion(store: VariableStore): number {
  return useSyncExternalStore(
    (fn) => store.subscribeAll(fn),
    () => store.version,
  )
}

export function useRunnerState(runner: SimulationRunner): RunnerState {
  return useSyncExternalStore(
    (fn) => runner.subscribe(fn),
    () => runner.getState(),
  )
}

export function usePlayerState(player: LessonPlayer): PlayerState {
  return useSyncExternalStore(
    (fn) => player.subscribe(fn),
    () => player.getState(),
  )
}

/** Drives the simulation clock from the browser's animation frames. */
export function useAnimationLoop(runner: SimulationRunner): void {
  useEffect(() => {
    let last = performance.now()
    let frame = 0
    const loop = (now: number) => {
      runner.tick(Math.min((now - last) / 1000, 0.25)) // a hidden tab must not cause a huge jump
      last = now
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [runner])
}

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  useEffect(() => {
    if (typeof matchMedia !== 'function') return
    const query = matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = () => setReduced(query.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])
  return reduced
}
