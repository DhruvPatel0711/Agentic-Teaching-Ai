import type { Scene } from '../engine/schema/types.generated'
import { formatValue } from '../engine/format/format'
import type { VariableStore } from '../engine/variables/store'

type El = Scene['elements'][number]

/** Plain-language facts about one element: what it is, what it connects to, and its live numbers. */
export function describeElement(scene: Scene, store: VariableStore, el: El): string[] {
  const label = (id: string) => scene.elements.find((e) => e.id === id)?.label ?? id
  const lines: string[] = []
  if (el.type === 'entity') lines.push(el.variant === 'machine' ? 'A machine that does work.' : 'A thing in the system.')
  if (el.type === 'crowd') lines.push(`A group of ${store.get(typeof el.count === 'string' ? el.count : '') ?? el.count} ${el.category ?? 'items'}.`)
  if (el.type === 'queue') {
    const len = store.get(el.lengthRef)
    const cap = typeof el.capacity === 'string' ? store.get(el.capacity) : el.capacity
    lines.push(`A waiting line: ${formatValue(len, 'integer')} of ${formatValue(cap, 'integer')} places taken.`)
  }
  for (const r of scene.relations ?? []) {
    if (r.source === el.id) lines.push(`Sends to ${label(r.target)}${r.label ? ` (“${r.label}”)` : ''}.`)
    if (r.target === el.id) lines.push(`Receives from ${label(r.source)}${r.label ? ` (“${r.label}”)` : ''}.`)
  }
  const status = scene.overlays?.statuses?.find((s) => s.target === el.id)
  if (status) {
    const v = store.get(status.variableRef)
    lines.push(`Watching ${scene.variables.find((x) => x.id === status.variableRef)?.description ?? status.variableRef}: ${formatValue(v, 'decimal', 2)}.`)
  }
  return lines
}
