// Panels that show a trace model. Each one reads the current frame; none of them runs an algorithm.
import { useState } from 'react'
import { ALGORITHMS, NAMES, parseValues, randomValues } from '../engine/algorithms/sort'
import { GRAPH_NAMES } from '../engine/algorithms/graph'
import type { Scene } from '../engine/schema/types.generated'
import type { TracePlayer, TraceState } from '../engine/trace/trace'

type Overlays = NonNullable<Scene['overlays']>

const TAG: Record<string, string> = { moved: '↔ moved', compare: '? compare', done: '✓ final', pivot: '◆ pivot' }

// ---- the array --------------------------------------------------------------------------------

export function ArrayPanel({ panel, state }: { panel: NonNullable<Overlays['arrays']>[number]; state: TraceState }) {
  const a = state.frame.array
  if (!a) return null
  const W = 560
  const H = 230
  const BASE = 170
  const max = Math.max(...a.values, 1)
  const slot = W / a.values.length
  const barW = Math.min(46, slot - 8)
  return (
    <figure className="sortfig">
      <figcaption>{panel.title} — {state.model.name}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label={`${state.model.name}. List now: ${a.values.join(', ')}.`}>
        {a.range && <rect className="range" x={a.range[0] * slot + 2} y={BASE + 34} width={(a.range[1] - a.range[0] + 1) * slot - 4} height={5} rx={2.5} />}
        {a.values.map((v, i) => {
          const h = Math.max(16, (v / max) * (BASE - 30))
          const x = i * slot + (slot - barW) / 2
          const role = a.roles[i] ?? ''
          return (
            <g key={i} className={`bar ${role}`}>
              <rect x={x} y={BASE - h} width={barW} height={h} rx={4} />
              <text className="bar-value" x={x + barW / 2} y={BASE - h - 6} textAnchor="middle">{v}</text>
              <text className="bar-index" x={x + barW / 2} y={BASE + 14} textAnchor="middle">{i}</text>
              <text className="bar-tag" x={x + barW / 2} y={BASE + 28} textAnchor="middle">{TAG[role] ?? ''}</text>
            </g>
          )
        })}
      </svg>
    </figure>
  )
}

// ---- the graph --------------------------------------------------------------------------------

const GW = 560
const GH = 340
const R = 22

export function GraphView({ panel, state, tree }: { panel: NonNullable<Overlays['graphs']>[number]; state: TraceState; tree: boolean }) {
  const g = state.frame.graph
  const label = (id: string) => panel.nodes.find((n) => n.id === id)?.label ?? id
  const pos = (id: string) => {
    const n = panel.nodes.find((x) => x.id === id)!
    return { x: 40 + (n.x / 10) * (GW - 80), y: 36 + (n.y / 10) * (GH - 90) }
  }
  const visited = Object.entries(g?.roles ?? {}).filter(([, r]) => r === 'visited' || r === 'current').map(([id]) => label(id))
  const arrows = tree || panel.directed
  return (
    <figure className="sortfig">
      <figcaption>{panel.title} — {state.model.name}</figcaption>
      <svg viewBox={`0 0 ${GW} ${GH}`} role="group" aria-label={`${state.model.name}. Visited so far: ${visited.join(', ') || 'none'}.`}>
        <defs>
          <marker id={`garrow-${panel.id}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" className="arrow-head" /></marker>
        </defs>
        {panel.edges.map((e, i) => {
          const a = pos(e.from)
          const b = pos(e.to)
          const d = Math.hypot(b.x - a.x, b.y - a.y) || 1
          const ux = (b.x - a.x) / d
          const uy = (b.y - a.y) / d
          const live = g?.edge && ((g.edge[0] === e.from && g.edge[1] === e.to) || (!panel.directed && g.edge[0] === e.to && g.edge[1] === e.from))
          return (
            <g key={i} className={live ? 'gedge live' : 'gedge'}>
              <line x1={a.x + ux * R} y1={a.y + uy * R} x2={b.x - ux * (R + (arrows ? 4 : 0))} y2={b.y - uy * (R + (arrows ? 4 : 0))} markerEnd={arrows ? `url(#garrow-${panel.id})` : undefined} />
              {e.weight !== undefined && <text className="edge-weight" x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - 6} textAnchor="middle">{e.weight}</text>}
              {live && <text className="edge-weight" x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 + 14} textAnchor="middle">looking here</text>}
            </g>
          )
        })}
        {panel.nodes.map((n) => {
          const p = pos(n.id)
          const role = g?.roles[n.id] ?? ''
          const tag = role === 'current' ? 'now' : role === 'visited' ? '✓' : role === 'frontier' ? '◇ next' : ''
          return (
            <g key={n.id} className={`gnode ${role}`} transform={`translate(${p.x} ${p.y})`}>
              <circle r={R} />
              <text className="gnode-label" y={5} textAnchor="middle">{n.label}</text>
              <text className="bar-tag" y={R + 15} textAnchor="middle">{tag}</text>
              {g?.dist && <text className="gdist" y={-R - 6} textAnchor="middle">{g.dist[n.id] === null ? '∞' : g.dist[n.id]}</text>}
            </g>
          )
        })}
      </svg>
    </figure>
  )
}

// ---- lists and code ---------------------------------------------------------------------------

export function ListPanelView({ panel, state }: { panel: NonNullable<Overlays['lists']>[number]; state: TraceState }) {
  if (!state.model.lists.includes(panel.list)) return null
  const items = state.frame.lists[panel.list] ?? []
  const tree = panel.list === 'tree'
  const inline = panel.list === 'queue' || panel.list === 'waiting' || panel.list === 'visited'
  return (
    <section className="listpanel" aria-label={panel.title}>
      <h2 className="mini">{panel.title}</h2>
      {items.length === 0 ? (
        <p className="hint">{inline ? 'Empty.' : 'Nothing open.'}</p>
      ) : inline ? (
        <p className="hint">{items.map((i) => i.text).join(' → ')}</p>
      ) : (
        <ol className={tree ? 'rtree' : 'stack'}>
          {items.map((it, i) => (
            <li key={`${it.text}${i}`} className={it.active ? (tree ? 'now' : 'top') : ''} aria-current={tree && it.active ? 'step' : undefined} style={tree ? { paddingLeft: `${(it.depth ?? 0) * 16}px` } : undefined}>
              <code>{it.text}</code>{!tree && it.active ? ' ← running' : ''}
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

export function CodePanelView({ panel, state }: { panel: NonNullable<Overlays['codes']>[number]; state: TraceState }) {
  return (
    <section className="codebox" aria-label={panel.title}>
      <ol>
        {state.model.code.map((line, i) => (
          <li key={i} className={i === state.frame.line ? 'now' : ''} aria-current={i === state.frame.line ? 'step' : undefined}><code>{line}</code></li>
        ))}
      </ol>
    </section>
  )
}

// ---- the sentence and the prediction ----------------------------------------------------------

export function TraceNote({ player, state }: { player: TracePlayer; state: TraceState }) {
  const p = state.frame.predict
  const guess = state.guess
  return (
    <div className="tracenote">
      <p className="narration-text" aria-live="polite">{state.frame.note}</p>
      {state.asking && p && (
        <div className="predict" role="group" aria-label="Prediction">
          <p>Predict: {p.question}</p>
          {p.options.map((o, i) => (
            <button key={o.id} type="button" className={i === 0 ? '' : 'secondary'} onClick={() => player.answer(o.id)}>{o.label}</button>
          ))}
        </div>
      )}
      {state.predicting && guess !== undefined && p && (
        <p role="status" className={guess === p.answer ? 'predict-result ok-note' : 'predict-result warn-note'}>
          {guess === p.answer ? '✓ Correct.' : '✕ Not quite.'} {p.reveal}
        </p>
      )}
      {state.predicting && <p className="hint">Predictions right so far: {state.score.right} of {state.score.total}.</p>}
    </div>
  )
}

// ---- controls ---------------------------------------------------------------------------------

export function TraceControls({ player, state, scene }: { player: TracePlayer; state: TraceState; scene: Scene }) {
  const kinds = new Set((scene.overlays?.controls ?? []).map((c) => c.kind))
  const [text, setText] = useState((state.spec.values ?? []).join(', '))
  const [error, setError] = useState<string | null>(null)
  const [seed, setSeed] = useState(1)
  const sort = state.spec.kind === 'sort'
  const hasPrediction = state.model.frames.some((f) => f.predict)
  const graph = scene.overlays?.graphs?.find((g) => g.id === state.spec.graph)
  const treeShaped = !!graph && graph.edges.every((e) => e.side)
  const options = sort ? ALGORITHMS.map((a) => ({ id: a as string, name: NAMES[a] })) : (Object.keys(GRAPH_NAMES) as (keyof typeof GRAPH_NAMES)[]).filter((a) => (['preorder', 'inorder', 'postorder'].includes(a) ? treeShaped : true)).map((a) => ({ id: a as string, name: GRAPH_NAMES[a] }))

  const apply = () => {
    const r = parseValues(text)
    if ('error' in r) return setError(r.error)
    setError(null)
    player.reconfigure({ values: r.values })
  }
  return (
    <div className="controls">
      <div className="actions" role="group" aria-label="Steps">
        <button type="button" onClick={() => player.back()} disabled={state.atStart}>← Back</button>
        <button type="button" className="primary" onClick={() => player.next()} disabled={state.atEnd || state.asking}>Step →</button>
        <button type="button" onClick={() => (state.running ? player.pause() : player.start())} disabled={state.atEnd}>{state.running ? 'Pause' : 'Run'}</button>
        <button type="button" className="secondary" onClick={() => player.reset()}>Reset</button>
        <label className="speed">Speed
          <select value={state.speed} onChange={(e) => player.setSpeed(Number(e.target.value))}>
            {[0.5, 1, 2, 4].map((s) => <option key={s} value={s}>{s}×</option>)}
          </select>
        </label>
      </div>
      <p className="clock">Step {state.index + 1} of {state.total}</p>
      {kinds.has('algorithm') && (
        <div className="control">
          <label htmlFor="trace-algorithm">Algorithm</label>
          <select id="trace-algorithm" value={state.spec.algorithm} onChange={(e) => player.reconfigure({ algorithm: e.target.value })}>
            {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </div>
      )}
      {sort && kinds.has('values') && (
        <div className="control">
          <label htmlFor="sort-values">List to sort</label>
          <input id="sort-values" type="text" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && apply()} aria-invalid={error !== null} aria-describedby="sort-values-hint" />
          <div className="editor-actions">
            <button type="button" onClick={apply}>Use this list</button>
            <button type="button" className="secondary" onClick={() => { const v = randomValues(seed + 1, state.spec.values?.length ?? 7); setSeed(seed + 1); setText(v.join(', ')); setError(null); player.reconfigure({ values: v }) }}>Shuffle</button>
          </div>
          <p id="sort-values-hint" className={error ? 'hint warn' : 'hint'}>{error ?? 'Whole numbers from 1 to 99, 2 to 16 of them.'}</p>
        </div>
      )}
      {hasPrediction && (
        <label className="check"><input type="checkbox" checked={state.predicting} onChange={(e) => player.setPredicting(e.target.checked)} /> {sort ? 'Predict before each comparison' : 'Predict which node comes next'}</label>
      )}
    </div>
  )
}
