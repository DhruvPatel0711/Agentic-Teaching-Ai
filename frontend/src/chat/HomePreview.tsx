import { useMemo } from 'react'
import quadratic from '../fixtures/scenes/quadratic-explorer.json'
import type { Scene } from '../engine/schema/types.generated'
import { SceneBody } from '../lab/SceneBody'

/** The one bright thing on the home screen: a real, working graph made from the same parts the tutor uses in chat. */
export function HomePreview() {
  const scene = useMemo(() => {
    const s = structuredClone(quadratic) as unknown as Scene
    // no draggable point here: its label would sit on the vertex's
    const plots = s.overlays?.plots?.map((p) => ({ ...p, points: p.points?.filter((pt) => pt.id !== 'pPoint') }))
    s.overlays = {
      plots,
      equations: s.overlays?.equations,
      controls: s.overlays?.controls?.filter((c) => ['kA', 'kB', 'kC'].includes(c.id)),
    }
    s.metadata = { ...s.metadata, title: 'Quadratic function' }
    return s
  }, [])
  return (
    <figure className="preview">
      <figcaption>Try it: change a number</figcaption>
      <SceneBody scene={scene} />
    </figure>
  )
}
