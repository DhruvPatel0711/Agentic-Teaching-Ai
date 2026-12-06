import type { Scene } from '../engine/schema/types.generated'
import type { VariableStore } from '../engine/variables/store'
import { describeElement } from './describe'
import { useStoreVersion } from './hooks'

export function Inspector({ scene, store, selected, onClose }: { scene: Scene; store: VariableStore; selected: string | null; onClose: () => void }) {
  useStoreVersion(store)
  const el = scene.elements.find((e) => e.id === selected)
  if (!el) {
    return <p className="hint inspector-hint">Select a part of the drawing (click, or Tab to it and press Enter) to see what it does.</p>
  }
  return (
    <section className="inspector" aria-label={`About ${el.label}`}>
      <div className="inspector-head">
        <h3>{el.label}</h3>
        <button type="button" className="secondary" onClick={onClose}>Close</button>
      </div>
      <ul>
        {describeElement(scene, store, el).map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
    </section>
  )
}
