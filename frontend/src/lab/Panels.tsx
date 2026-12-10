import { CATEGORY_SYMBOL, formatValue, rate } from '../engine/format/format'
import type { Scene } from '../engine/schema/types.generated'
import type { VariableStore } from '../engine/variables/store'
import { useStoreVersion, useVariable } from './hooks'

type Overlays = NonNullable<Scene['overlays']>

export function MetricCard({ card, store }: { card: NonNullable<Overlays['metricCards']>[number]; store: VariableStore }) {
  const value = useVariable(store, card.variableRef)
  const unit = store.defs.get(card.variableRef)?.unit
  const rating = rate(value, card.thresholds)
  return (
    <div className={`metric ${rating ? `cat-${rating.category}` : ''}`}>
      <div className="metric-label">{card.label}</div>
      <div className="metric-value" aria-label={`${card.label}: ${formatValue(value, card.format, card.precision, card.currency)}`}>
        {formatValue(value, card.format, card.precision, card.currency)}
        {value !== null && unit && card.format !== 'seconds' && card.format !== 'percent' && card.format !== 'money' && <span className="unit"> {unit}</span>}
      </div>
      {rating && (
        <div className="metric-rating">
          <span aria-hidden="true">{CATEGORY_SYMBOL[rating.category]}</span> {rating.label}
        </div>
      )}
    </div>
  )
}

export function Gauge({ gauge, store }: { gauge: NonNullable<Overlays['gauges']>[number]; store: VariableStore }) {
  const value = useVariable(store, gauge.variableRef)
  const rating = rate(value, gauge.thresholds)
  const span = gauge.max - gauge.min
  const share = typeof value === 'number' ? Math.min(1, Math.max(0, (value - gauge.min) / span)) : 0
  const text = value === null ? 'unavailable' : `${Math.round(share * 100)}%${rating ? `, ${rating.label}` : ''}`
  return (
    <div className="gauge">
      <div className="gauge-head">
        <span>{gauge.label}</span>
        <span className={rating ? `cat-${rating.category} gauge-word` : 'gauge-word'}>
          {rating && <span aria-hidden="true">{CATEGORY_SYMBOL[rating.category]} </span>}
          {value === null ? '—' : `${Math.round(share * 100)}%`}
        </span>
      </div>
      <div
        className="gauge-track"
        role="meter"
        aria-label={gauge.label}
        aria-valuemin={gauge.min}
        aria-valuemax={gauge.max}
        aria-valuenow={typeof value === 'number' ? value : undefined}
        aria-valuetext={text}
      >
        <div className={`gauge-fill ${rating ? `cat-${rating.category}` : ''}`} style={{ transform: `scaleX(${share})` }} />
      </div>
    </div>
  )
}

const W = 420
const H = 150
const PAD = { l: 34, r: 8, t: 8, b: 22 }

export function Chart({ chart, store }: { chart: NonNullable<Overlays['charts']>[number]; store: VariableStore }) {
  useStoreVersion(store) // history grows without a change event per point
  const window = chart.windowSeconds ?? 60
  const series = chart.series.map((s) => ({ s, points: store.history(s.variableRef) }))
  const latest = Math.max(0, ...series.map(({ points }) => points.at(-1)?.[0] ?? 0))
  const from = Math.max(0, latest - window)
  const visible = series.map(({ s, points }) => ({
    s,
    points: points.filter(([t, v]) => t >= from && typeof v === 'number') as [number, number][],
  }))
  const values = visible.flatMap(({ points }) => points.map(([, v]) => v))
  const yMin = chart.yMin ?? Math.min(0, ...values)
  const yMax = Math.max(chart.yMax ?? 0, ...values, yMin + 1)
  const x = (t: number) => PAD.l + ((t - from) / (window || 1)) * (W - PAD.l - PAD.r)
  const y = (v: number) => H - PAD.b - ((v - yMin) / (yMax - yMin)) * (H - PAD.t - PAD.b)

  const summary = visible
    .map(({ s, points }) => {
      const last = points.at(-1)?.[1]
      const max = points.length ? Math.max(...points.map(([, v]) => v)) : null
      return last === undefined ? `${s.label}: no data yet` : `${s.label}: now ${formatValue(last, 'decimal', 0)}, highest ${formatValue(max, 'decimal', 0)} in the last ${window} seconds`
    })
    .join('. ')

  return (
    <figure className="chart">
      <figcaption>{chart.title}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${chart.title}. ${summary}`}>
        <line className="axis" x1={PAD.l} y1={H - PAD.b} x2={W - PAD.r} y2={H - PAD.b} />
        <line className="axis" x1={PAD.l} y1={PAD.t} x2={PAD.l} y2={H - PAD.b} />
        <text className="tick" x={PAD.l - 6} y={y(yMax) + 4} textAnchor="end">{Math.round(yMax)}</text>
        <text className="tick" x={PAD.l - 6} y={y(yMin) + 4} textAnchor="end">{Math.round(yMin)}</text>
        <text className="tick" x={PAD.l} y={H - 6}>{Math.round(from)} s</text>
        <text className="tick" x={W - PAD.r} y={H - 6} textAnchor="end">{Math.round(from + window)} s</text>
        {visible.map(({ s, points }, i) => (
          <polyline
            key={s.id}
            className={`line line-${i}`}
            points={stepped(points, x, y)}
            fill="none"
          />
        ))}
        {values.length === 0 && <text className="empty-chart" x={W / 2} y={H / 2} textAnchor="middle">Press Start to draw the line</text>}
      </svg>
      <p className="sr-only">{summary}</p>
    </figure>
  )
}

/** Counts jump from one whole number to the next, so draw steps rather than slopes. */
function stepped(points: [number, number][], x: (t: number) => number, y: (v: number) => number): string {
  const out: string[] = []
  points.forEach(([t, v], i) => {
    if (i > 0) out.push(`${x(t).toFixed(1)},${y(points[i - 1][1]).toFixed(1)}`)
    out.push(`${x(t).toFixed(1)},${y(v).toFixed(1)}`)
  })
  return out.join(' ')
}
