import { useEffect, useMemo, useState } from 'react'
import { GRAPH_NAMES, GRAPH_PSEUDOCODE, TREE_ALGORITHMS, traceGraph, type GraphSpec } from '../engine/algorithms/graph'
import type { Scene } from '../engine/schema/types.generated'
import { usePrefersReducedMotion } from './hooks'

type Graph = NonNullable<NonNullable<Scene['overlays']>['graphs']>[number]

const W = 560
const H = 340
const R = 22

/** Watch a graph or tree algorithm work, one action at a time, forward and back. */
export function GraphBody({ scene }: { scene: Scene }) {
  const g = scene.overlays?.graphs?.[0]
  return g ? <GraphDemo key={g.id} g={g} /> : null
}

function GraphDemo({ g }: { g: Graph }) {
  const spec: GraphSpec = useMemo(() => ({ nodes: g.nodes, edges: g.edges, directed: g.directed ?? false, start: g.start }), [g])
  const steps = useMemo(() => traceGraph(g.algorithm, spec), [g.algorithm, spec])
  const last = steps.length - 1
  const [index, setIndex] = useState(0)
  const [running, setRunning] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [predict, setPredict] = useState(false)
  const [answers, setAnswers] = useState<Record<number, string>>({})
  const reduced = usePrefersReducedMotion()
  const step = steps[index]
  const isTree = TREE_ALGORITHMS.includes(g.algorithm)
  const asking = predict && step.predict !== undefined && answers[index] === undefined
  const guess = answers[index]
  const score = useMemo(() => {
    const done = Object.entries(answers).filter(([i]) => steps[Number(i)]?.predict !== undefined)
    return { right: done.filter(([i, a]) => steps[Number(i)].predict === a).length, total: done.length }
  }, [answers, steps])

  const playing = running && index < last && !asking
  useEffect(() => {
    if (!playing) return
    const t = setTimeout(() => setIndex((i) => i + 1), (reduced ? 900 : 700) / speed)
    return () => clearTimeout(t)
  }, [playing, index, speed, reduced])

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

  const pos = (id: string) => {
    const n = g.nodes.find((x) => x.id === id)!
    return { x: 40 + (n.x / 10) * (W - 80), y: 36 + (n.y / 10) * (H - 90) }
  }
  const label = (id: string) => g.nodes.find((n) => n.id === id)?.label ?? id
  const role = (id: string) => (step.current === id ? 'current' : step.visited.includes(id) ? 'visited' : step.frontier.includes(id) ? 'frontier' : '')
  const tag = (id: string) => (role(id) === 'current' ? 'now' : role(id) === 'visited' ? '✓' : role(id) === 'frontier' ? '◇ next' : '')
  const reachedDist = step.dist

  return (
    <div className="lab-grid sort">
      <section className="lab-main">
        <figure className="sortfig">
          <figcaption>{g.title} — {GRAPH_NAMES[g.algorithm]}</figcaption>
          <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label={`${GRAPH_NAMES[g.algorithm]}. Visited so far: ${step.visited.map(label).join(', ') || 'none'}.`}>
            <defs>
              <marker id="garrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" className="arrow-head" /></marker>
            </defs>
            {g.edges.map((e, i) => {
              const a = pos(e.from)
              const b = pos(e.to)
              const d = Math.hypot(b.x - a.x, b.y - a.y) || 1
              const ux = (b.x - a.x) / d
              const uy = (b.y - a.y) / d
              const live = step.edge && ((step.edge[0] === e.from && step.edge[1] === e.to) || (!g.directed && step.edge[0] === e.to && step.edge[1] === e.from))
              return (
                <g key={i} className={live ? 'gedge live' : 'gedge'}>
                  <line x1={a.x + ux * R} y1={a.y + uy * R} x2={b.x - ux * (R + (isTree || g.directed ? 4 : 0))} y2={b.y - uy * (R + (isTree || g.directed ? 4 : 0))} markerEnd={isTree || g.directed ? 'url(#garrow)' : undefined} />
                  {e.weight !== undefined && <text className="edge-weight" x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - 6} textAnchor="middle">{e.weight}</text>}
                  {live && <text className="edge-weight" x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 + 14} textAnchor="middle">looking here</text>}
                </g>
              )
            })}
            {g.nodes.map((n) => {
              const p = pos(n.id)
              return (
                <g key={n.id} className={`gnode ${role(n.id)}`} transform={`translate(${p.x} ${p.y})`}>
                  <circle r={R} />
                  <text className="gnode-label" y={5} textAnchor="middle">{n.label}</text>
                  <text className="bar-tag" y={R + 15} textAnchor="middle">{tag(n.id)}</text>
                  {reachedDist && <text className="gdist" y={-R - 6} textAnchor="middle">{reachedDist[n.id] === null ? '∞' : reachedDist[n.id]}</text>}
                </g>
              )
            })}
          </svg>
          <p className="narration-text" aria-live="polite">{step.note}</p>
        </figure>

        {asking && (
          <div className="predict" role="group" aria-label="Prediction">
            <p>Predict: which node will the algorithm pick next?</p>
            {step.frontier.map((id) => (
              <button key={id} type="button" onClick={() => setAnswers((a) => ({ ...a, [index]: id }))}>{label(id)}</button>
            ))}
          </div>
        )}
        {predict && guess !== undefined && step.predict !== undefined && (
          <p role="status" className={guess === step.predict ? 'predict-result ok-note' : 'predict-result warn-note'}>
            {guess === step.predict ? '✓ Correct.' : '✕ Not quite.'} It picks {label(step.predict)}.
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
            <button type="button" className="secondary" onClick={() => { setIndex(0); setRunning(false); setAnswers({}) }}>Reset</button>
            <label className="speed">Speed
              <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
                {[0.5, 1, 2, 4].map((s) => <option key={s} value={s}>{s}×</option>)}
              </select>
            </label>
          </div>
          <p className="clock">Step {index + 1} of {steps.length}</p>
          {!isTree && g.algorithm !== 'dfs' && (
            <p className="hint">{g.algorithm === 'bfs' ? 'Queue' : 'Waiting (closest first)'}: {step.frontier.length ? step.frontier.map(label).join(' → ') : 'empty'}</p>
          )}
          <p className="hint">{isTree ? 'Output so far' : 'Visited in order'}: {step.visited.length ? step.visited.map(label).join(' → ') : 'nothing yet'}</p>
          {g.algorithm !== 'bfs' && g.algorithm !== 'dijkstra' && step.stack.length > 0 && (
            <section aria-label="Call stack">
              <h3 className="mini">Call stack</h3>
              <ol className="stack">
                {[...step.stack].reverse().map((c, i) => <li key={`${c}${i}`} className={i === 0 ? 'top' : ''}><code>{c}</code>{i === 0 ? ' ← running' : ''}</li>)}
              </ol>
            </section>
          )}
          <label className="check"><input type="checkbox" checked={predict} onChange={(e) => { setPredict(e.target.checked); setRunning(false) }} disabled={!['bfs', 'dfs', 'dijkstra'].includes(g.algorithm)} /> Predict which node comes next</label>
        </div>
        <section className="codebox" aria-label="Pseudocode">
          <ol>
            {GRAPH_PSEUDOCODE[g.algorithm].map((line, i) => (
              <li key={i} className={i === step.line ? 'now' : ''} aria-current={i === step.line ? 'step' : undefined}><code>{line}</code></li>
            ))}
          </ol>
        </section>
      </aside>
    </div>
  )
}
