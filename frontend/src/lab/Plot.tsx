import { useMemo, useRef } from 'react'
import { compileCurve, sampleCurve, type Curve } from '../engine/math/curve'
import type { Scene } from '../engine/schema/types.generated'
import { roleOf } from '../engine/validate/validate'
import type { VariableStore } from '../engine/variables/store'
import { useStoreVersion } from './hooks'

type PlotSpec = NonNullable<NonNullable<Scene['overlays']>['plots']>[number]

const W = 520
const H = 340
const PAD = { l: 40, r: 14, t: 14, b: 30 }
// Lines differ by dash as well as colour, so they are told apart without colour.
const DASH = ['', '8 5', '2 5', '10 4 2 4']

/** A nice tick step (1, 2, 5 times a power of ten) giving about five to eight ticks. */
function tickStep(span: number): number {
  const raw = span / 6
  const mag = 10 ** Math.floor(Math.log10(raw))
  const f = raw / mag
  return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * mag
}

function ticks(min: number, max: number): number[] {
  const step = tickStep(max - min)
  const out: number[] = []
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(Number(v.toPrecision(12)))
  return out
}

// big axis numbers shortened (a growing savings pot reaches millions): 1.5M, 250k
const fmt = (n: number) =>
  Math.abs(n) >= 1e6 ? `${Number((n / 1e6).toFixed(2))}M` : Math.abs(n) >= 1e4 ? `${Number((n / 1e3).toFixed(1))}k` : String(Number(n.toFixed(3)))

export function Plot({ plot, store }: { plot: PlotSpec; store: VariableStore }) {
  useStoreVersion(store) // any variable may change the curves
  const svg = useRef<SVGSVGElement>(null)
  const curves = useMemo(() => new Map<string, Curve>(plot.curves.map((c) => [c.id, compileCurve(c.expression)])), [plot])
  const get = (n: string) => store.get(n) ?? undefined
  // an axis limit may follow a variable, so a calculator's chart rescales as its inputs change
  const limit = (v: number | string, fallback: number) => {
    const n = typeof v === 'number' ? v : store.get(v)
    return typeof n === 'number' && Number.isFinite(n) ? n : fallback
  }
  const xMin = limit(plot.xMin, 0)
  const yMin = limit(plot.yMin, 0)
  const xMax = Math.max(limit(plot.xMax, xMin + 1), xMin + 1e-9)
  const yMax = Math.max(limit(plot.yMax, yMin + 1), yMin + 1e-9)
  const view = { xMin, xMax, yMin, yMax }
  const sx = (x: number) => PAD.l + ((x - xMin) / (xMax - xMin)) * (W - PAD.l - PAD.r)
  const sy = (y: number) => H - PAD.b - ((y - yMin) / (yMax - yMin)) * (H - PAD.t - PAD.b)
  const xOf = (px: number) => xMin + ((px - PAD.l) / (W - PAD.l - PAD.r)) * (xMax - xMin)
  const xs = ticks(xMin, xMax)
  const ys = ticks(yMin, yMax)

  const drag = (xRef: string, e: React.PointerEvent) => {
    const box = svg.current?.getBoundingClientRect()
    if (!box) return
    const px = ((e.clientX - box.left) / box.width) * W
    store.set(xRef, xOf(px), { paused: true })
  }

  const summary = plot.curves
    .map((c) => `${c.label}: y = ${c.expression}`)
    .concat((plot.points ?? []).map((p) => {
      const x = store.get(p.xRef)
      const y = typeof x === 'number' ? curves.get(p.curve)?.at(x, get) : null
      return typeof x === 'number' && typeof y === 'number' ? `${p.label} at x = ${fmt(x)}, y = ${fmt(y)}` : `${p.label}: not available`
    }))
    .join('. ')

  return (
    <figure className="plot">
      <figcaption>{plot.title}</figcaption>
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} role="group" aria-label={`${plot.title}. ${summary}`}>
        <defs>
          <clipPath id={`clip-${plot.id}`}>
            <rect x={PAD.l} y={PAD.t} width={W - PAD.l - PAD.r} height={H - PAD.t - PAD.b} />
          </clipPath>
        </defs>
        <g aria-hidden="true">
          {xs.map((v) => <line key={`gx${v}`} className="grid" x1={sx(v)} x2={sx(v)} y1={PAD.t} y2={H - PAD.b} />)}
          {ys.map((v) => <line key={`gy${v}`} className="grid" x1={PAD.l} x2={W - PAD.r} y1={sy(v)} y2={sy(v)} />)}
          {yMin <= 0 && yMax >= 0 && <line className="axis strong" x1={PAD.l} x2={W - PAD.r} y1={sy(0)} y2={sy(0)} />}
          {xMin <= 0 && xMax >= 0 && <line className="axis strong" x1={sx(0)} x2={sx(0)} y1={PAD.t} y2={H - PAD.b} />}
          {xs.map((v) => <text key={`tx${v}`} className="tick" x={sx(v)} y={H - PAD.b + 16} textAnchor="middle">{fmt(v)}</text>)}
          {ys.map((v) => <text key={`ty${v}`} className="tick" x={PAD.l - 6} y={sy(v) + 4} textAnchor="end">{fmt(v)}</text>)}
        </g>
        <g clipPath={`url(#clip-${plot.id})`}>
          {plot.curves.map((c, i) =>
            sampleCurve(curves.get(c.id)!, get, view).map((part, k) => (
              <polyline
                key={`${c.id}${k}`}
                className={`curve curve-${i}`}
                strokeDasharray={DASH[i]}
                fill="none"
                points={part.map(([x, y]) => `${sx(x).toFixed(1)},${sy(y).toFixed(1)}`).join(' ')}
              />
            )),
          )}
        </g>
        {(plot.points ?? []).map((p) => {
          const def = store.defs.get(p.xRef)
          const x = store.get(p.xRef)
          const y = typeof x === 'number' ? curves.get(p.curve)?.at(x, get) : null
          if (typeof x !== 'number' || typeof y !== 'number') return null
          const movable = def !== undefined && roleOf(def) === 'input'
          if (x < xMin || x > xMax || y < yMin || y > yMax) return null
          const min = def?.constraints?.min ?? xMin
          const max = def?.constraints?.max ?? xMax
          const step = def?.constraints?.step ?? (max - min) / 100
          return (
            <g key={p.id} className={movable ? 'dot movable' : 'dot'} transform={`translate(${sx(x)} ${sy(y)})`}>
              <circle
                r={movable ? 8 : 6}
                role={movable ? 'slider' : undefined}
                tabIndex={movable ? 0 : undefined}
                aria-label={movable ? `${p.label}, x value` : undefined}
                aria-valuemin={movable ? min : undefined}
                aria-valuemax={movable ? max : undefined}
                aria-valuenow={movable ? Number(x.toFixed(3)) : undefined}
                aria-valuetext={movable ? `x ${fmt(x)}, y ${fmt(y)}` : undefined}
                onPointerDown={movable ? (e) => { e.currentTarget.setPointerCapture(e.pointerId); drag(p.xRef, e) } : undefined}
                onPointerMove={movable ? (e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) drag(p.xRef, e) } : undefined}
                onKeyDown={
                  movable
                    ? (e) => {
                        const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0
                        if (d) {
                          e.preventDefault()
                          store.set(p.xRef, x + d * step * (e.shiftKey ? 5 : 1), { paused: true })
                        }
                      }
                    : undefined
                }
              />
              <text className="dot-label" x={10} y={-10}>{movable ? `${p.label} (${fmt(x)}, ${fmt(y)})` : `${p.label} (${fmt(x)}, ${fmt(y)})`}</text>
            </g>
          )
        })}
      </svg>
      <ul className="legend" aria-hidden="true">
        {plot.curves.map((c, i) => (
          <li key={c.id}>
            <svg width="34" height="10"><line x1="0" x2="34" y1="5" y2="5" className={`curve curve-${i}`} strokeDasharray={DASH[i]} /></svg> {c.label}
          </li>
        ))}
      </ul>
    </figure>
  )
}
