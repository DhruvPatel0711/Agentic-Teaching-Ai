import { useEffect, useRef, useState } from 'react'
import type { Scene } from '../engine/schema/types.generated'
import { SceneBody } from './SceneBody'
import { ShareBar } from './ShareBar'

/** One saved scene, opened from "Your scenes". */
export function SavedScene({ id }: { id: string }) {
  const [scene, setScene] = useState<Scene | null>(null)
  const [error, setError] = useState<string | null>(null)
  const main = useRef<HTMLElement>(null)
  useEffect(() => {
    fetch(`/api/scenes/${id}`).then((r) => (r.ok ? r.json() : Promise.reject(new Error('That scene is gone.')))).then((d) => setScene(d.scene)).catch((e) => setError(String(e.message ?? e)))
  }, [id])
  return (
    <main className="lab" ref={main}>
      <header>
        <a href="#/gallery" className="back">← All scenes</a>
        {scene && <h1>{scene.metadata.title}</h1>}
      </header>
      {error && <p className="error" role="alert">{error}</p>}
      {scene && (
        <>
          <ShareBar scene={scene} within={main} />
          <SceneBody scene={scene} resumeKey={`saved:${id}`} />
        </>
      )}
    </main>
  )
}
