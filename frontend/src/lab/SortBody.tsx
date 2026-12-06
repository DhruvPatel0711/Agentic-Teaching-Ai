import { useEffect, useMemo, useState } from 'react'
import { ALGORITHMS, NAMES, PSEUDOCODE, parseValues, randomValues, trace, type Algorithm } from '../engine/algorithms/sort'
import type { Scene } from '../engine/schema/types.generated'
import { usePrefersReducedMotion } from './hooks'
import { CallPanels, WorkChart } from './SortPanels'

type Sort = NonNullable<NonNullable<Scene['overlays']>['sorts']>[number]

const W = 560
const H = 230
const BASE = 170

/** Watch a sorting algorithm work, one action at a time, forward and back. */
export function SortBody({ scene }: { scene: Scene }) {
  const demo = scene.overlays?.sorts?.[0]
  return demo ? <SortDemo key={demo.id} demo={demo} /> : null
}

function SortDemo({ demo }: { demo: Sort }) {
  const [algorithm, setAlgorithm] = useState<Algorithm>(demo.algorithm)
  const [values, setValues] = useState<number[]>(demo.values)
  const [text, setText] = useState(demo.values.join(', '))
  const [error, setError] = useState<string | null>(null)
  const [index, setIndex] = useState(0)
  const [running, setRunning] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [predict, setPredict] = useState(false)
  const [answers, setAnswers] = useState<Record<number, boolean>>({}) // step -> what the learner guessed
  const [seed, setSeed] = useState(1)
  const reduced = usePrefersReducedMotion()

  const steps = useMemo(() => trace(algorithm, values), [algorithm, values])
  const step = steps[Math.min(index, steps.length - 1)]
  const last = steps.length - 1
  const asking = predict && step.willMove !== undefined && answers[index] === undefined
  const guessed = answers[index]
  const score = useMemo(() => {
    const done = Object.entries(answers).filter(([i]) => steps[Number(i)]?.willMove !== undefined)
    return { right: done.filter(([i, g]) => steps[Number(i)].willMove === g).length, total: done.length }
  }, [answers, steps])

  const restart = (next: { algorithm?: Algorithm; values?: number[] }) => {
    if (next.algorithm) setAlgorithm(next.algorithm)
    if (next.values) {
      setValues(next.values)
      setText(next.values.join(', '))
    }
    setIndex(0)
    setRunning(false)
    setAnswers({})
  }

  // Run: advance by itself; it stops at the end and while a prediction is waiting.
  const playing = running && index < last && !asking
  useEffect(() => {
    if (!playing) return
    const t = setTimeout(() => setIndex((i) => i + 1), (reduced ? 900 : 650) / speed)
    return () => clearTimeout(t)
  }, [playing, index, speed, reduced])

  // Left and right arrows step (unless typing).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (e.key === 'ArrowRight' && !asking) setIndex((i) => Math.min(i + 1, last))
      if (e.key === 'ArrowLeft') setIndex((i) => Math.max(i - 1, 0))
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [asking, last])

  const apply = () => {
    const r = parseValues(text)
    if ('error' in r) return setError(r.error)
    setError(null)
    restart({ values: r.values })
  }

  const max = Math.max(...values, 1)
  const slot = W / values.length
  const barW = Math.min(46, slot - 8)
  const role = (i: number) => (step.moved?.includes(i) ? 'moved' : step.compare?.includes(i) ? 'compare' : step.done.includes(i) ? 'done' : step.pivot === i ? 'pivot' : '')
  const tag = (i: number) => (role(i) === 'moved' ? '↔ moved' : role(i) === 'compare' ? '? compare' : role(i) === 'done' ? '✓ final' : role(i) === 'pivot' ? '◆ pivot' : '')

  return (
    <div className="lab-grid sort">
      <section className="lab-main">
        <figure className="sortfig">
          <figcaption>{demo.title} — {NAMES[algorithm]}</figcaption>
          <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label={`${NAMES[algorithm]}. List now: ${step.array.join(', ')}.`}>
            {step.range && (
              <rect className="range" x={step.range[0] * slot + 2} y={BASE + 34} width={(step.range[1] - step.range[0] + 1) * slot - 4} height={5} rx={2.5} />
            )}
            {step.array.map((v, i) => {
              const h = Math.max(16, (v / max) * (BASE - 30))
              const x = i * slot + (slot - barW) / 2
              return (
                <g key={i} className={`bar ${role(i)}`}>
                  <rect x={x} y={BASE - h} width={barW} height={h} rx={4} />
                  <text className="bar-value" x={x + barW / 2} y={BASE - h - 6} textAnchor="middle">{v}</text>
                  <text className="bar-index" x={x + barW / 2} y={BASE + 14} textAnchor="middle">{i}</text>
                  <text className="bar-tag" x={x + barW / 2} y={BASE + 28} textAnchor="middle">{tag(i)}</text>
                </g>
              )
            })}
          </svg>
          <p className="narration-text" aria-live="polite">{step.note}</p>
        </figure>

        <CallPanels steps={steps} index={index} />
        <WorkChart selected={algorithm} />
        {asking && (
          <div className="predict" role="group" aria-label="Prediction">
            <p>
              Predict: will <strong>{step.array[step.compare![0]]}</strong> (position {step.compare![0]}) and{' '}
              <strong>{step.array[step.compare![1]]}</strong> (position {step.compare![1]}) cause a change in the list?
            </p>
            <button type="button" onClick={() => setAnswers((a) => ({ ...a, [index]: true }))}>Yes, something moves</button>
            <button type="button" className="secondary" onClick={() => setAnswers((a) => ({ ...a, [index]: false }))}>No, it stays</button>
          </div>
        )}
        {predict && guessed !== undefined && step.willMove !== undefined && (
          <p role="status" className={guessed === step.willMove ? 'predict-result ok-note' : 'predict-result warn-note'}>
            {guessed === step.willMove ? '✓ Correct.' : '✕ Not quite.'} {step.willMove ? 'Something does move after this comparison.' : 'Nothing moves after this comparison.'}
          </p>
        )}
        {predict && <p className="hint">Predictions right so far: {score.right} of {score.total}.</p>}
      </section>

      <aside className="lab-side">
        <div className="controls">
          <div className="actions" role="group" aria-label="Steps">
            <button type="button" onClick={() => { setRunning(false); setIndex((i) => Math.max(i - 1, 0)) }} disabled={index === 0}>← Back</button>
            <button type="button" className="primary" onClick={() => setIndex((i) => Math.min(i + 1, last))} disabled={index >= last || asking}>Step →</button>
            <button type="button" onClick={() => setRunning(!playing)} disabled={index >= last}>{playing ? 'Pause' : 'Run'}</button>
            <button type="button" className="secondary" onClick={() => restart({})}>Reset</button>
            <label className="speed">Speed
              <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
                {[0.5, 1, 2, 4].map((s) => <option key={s} value={s}>{s}×</option>)}
              </select>
            </label>
          </div>
          <p className="clock">Step {index + 1} of {steps.length}</p>
          <div className="control">
            <label htmlFor="sort-algorithm">Algorithm</label>
            <select id="sort-algorithm" value={algorithm} onChange={(e) => restart({ algorithm: e.target.value as Algorithm })}>
              {ALGORITHMS.map((a) => <option key={a} value={a}>{NAMES[a]}</option>)}
            </select>
          </div>
          <div className="control">
            <label htmlFor="sort-values">List to sort</label>
            <input id="sort-values" type="text" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && apply()} aria-invalid={error !== null} aria-describedby="sort-values-hint" />
            <div className="editor-actions">
              <button type="button" onClick={apply}>Use this list</button>
              <button type="button" className="secondary" onClick={() => { setSeed((s) => s + 1); restart({ values: randomValues(seed + 1, values.length) }); setError(null) }}>Shuffle</button>
            </div>
            <p id="sort-values-hint" className={error ? 'hint warn' : 'hint'}>{error ?? 'Whole numbers from 1 to 99, 2 to 16 of them.'}</p>
          </div>
          <label className="check"><input type="checkbox" checked={predict} onChange={(e) => { setPredict(e.target.checked); setRunning(false) }} /> Predict before each comparison</label>
        </div>

        <div className="metrics">
          <div className="metric"><div className="metric-label">Comparisons</div><div className="metric-value" aria-label={`Comparisons: ${step.comparisons}`}>{step.comparisons}</div></div>
          <div className="metric"><div className="metric-label">Moves</div><div className="metric-value" aria-label={`Moves: ${step.moves}`}>{step.moves}</div></div>
        </div>

        <section className="codebox" aria-label="Pseudocode">
          <ol>
            {PSEUDOCODE[algorithm].map((line, i) => (
              <li key={i} className={i === step.line ? 'now' : ''} aria-current={i === step.line ? 'step' : undefined}>
                <code>{line}</code>
              </li>
            ))}
          </ol>
        </section>
      </aside>
    </div>
  )
}
