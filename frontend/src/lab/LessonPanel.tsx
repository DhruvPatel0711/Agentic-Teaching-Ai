import { useEffect } from 'react'
import type { LessonPlayer, PlayerState } from '../engine/lesson/lesson'
import { useNarration } from './narration'

/** The narration and step buttons of a lesson. */
export function LessonPanel({ player, state, resumeKey }: { player: LessonPlayer; state: PlayerState; resumeKey?: string }) {
  const voice = useNarration(state.narration)
  // Reopening a conversation continues the lesson at the step the learner reached.
  useEffect(() => {
    const saved = resumeKey ? Number(localStorage.getItem(resumeKey)) : 0
    if (saved > 0) player.goTo(saved)
  }, [player, resumeKey])
  useEffect(() => {
    if (resumeKey && state.index > 0) localStorage.setItem(resumeKey, String(state.index))
  }, [resumeKey, state.index])
  return (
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
  )
}
