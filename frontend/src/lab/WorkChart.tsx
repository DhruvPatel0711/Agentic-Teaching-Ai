import { ALGORITHMS, NAMES, WORK_SIZES, workByAlgorithm, type Algorithm } from '../engine/algorithms/sort'

const DASH = ['', '8 5', '2 5', '10 4 2 4', '3 3', '14 4']
const COLOR = ['var(--accent)', 'var(--information)', 'var(--warning)', 'var(--critical)', 'var(--neutral)', 'var(--ink)']

/** How much work each algorithm does as lists grow. Computed by really running them. */
export function WorkChart({ selected }: { selected: Algorithm }) {
  const work = workByAlgorithm()
  const W = 520
  const H = 230
  const P = { l: 44, r: 12, t: 12, b: 34 }
  const maxY = Math.max(...ALGORITHMS.flatMap((a) => work[a]))
  const maxX = WORK_SIZES[WORK_SIZES.length - 1]
  const x = (n: number) => P.l + (n / maxX) * (W - P.l - P.r)
  const y = (v: number) => H - P.b - (v / maxY) * (H - P.t - P.b)
  const summary = ALGORITHMS.map((a) => `${NAMES[a]}: ${work[a].at(-1)} at ${maxX} items`).join('. ')
  return (
    <figure className="workchart">
      <figcaption>Work needed as the list grows (comparisons + moves)</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Work for lists of 4 to ${maxX} items. ${summary}`}>
        <line className="axis strong" x1={P.l} x2={W - P.r} y1={H - P.b} y2={H - P.b} />
        <line className="axis strong" x1={P.l} x2={P.l} y1={P.t} y2={H - P.b} />
        {WORK_SIZES.map((n) => <text key={n} className="tick" x={x(n)} y={H - P.b + 16} textAnchor="middle">{n}</text>)}
        <text className="tick" x={W / 2} y={H - 4} textAnchor="middle">items in the list</text>
        <text className="tick" x={P.l - 6} y={y(maxY) + 4} textAnchor="end">{maxY}</text>
        <text className="tick" x={P.l - 6} y={y(0) + 4} textAnchor="end">0</text>
        {ALGORITHMS.map((a, i) => (
          <polyline
            key={a}
            fill="none"
            stroke={COLOR[i]}
            strokeDasharray={DASH[i]}
            strokeWidth={a === selected ? 4 : 2}
            opacity={a === selected ? 1 : 0.75}
            points={WORK_SIZES.map((n, k) => `${x(n).toFixed(1)},${y(work[a][k]).toFixed(1)}`).join(' ')}
          />
        ))}
      </svg>
      <ul className="legend" aria-hidden="true">
        {ALGORITHMS.map((a, i) => (
          <li key={a}><svg width="34" height="10"><line x1="0" x2="34" y1="5" y2="5" stroke={COLOR[i]} strokeWidth="2.6" strokeDasharray={DASH[i]} /></svg> {NAMES[a]}{a === selected ? ' (selected)' : ''}</li>
        ))}
      </ul>
    </figure>
  )
}
