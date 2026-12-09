import { Download, Image as ImageIcon, Share2 } from 'lucide-react'
import { useState, type RefObject } from 'react'
import type { Scene } from '../engine/schema/types.generated'
import { downloadSharePage, downloadStagePicture } from './shareScene'

/** Ways to take a scene with you: a page anyone can open offline, or a picture of what is on screen. */
export function ShareBar({ scene, within }: { scene: Scene; within: RefObject<HTMLElement | null> }) {
  const [error, setError] = useState<string | null>(null)
  const name = scene.metadata.title.replace(/[^\w -]/g, '').trim().replace(/\s+/g, '-').slice(0, 50) || 'scene'
  const run = (job: () => Promise<void>) => { setError(null); job().catch((e) => setError(e instanceof Error ? e.message : String(e))) }
  return (
    <div className="share-bar" role="group" aria-label="Share this visual">
      <button type="button" className="chip-btn" onClick={() => run(() => downloadSharePage(scene))} title="One file that opens in any browser, offline"><Share2 size={14} aria-hidden="true" /> Share as a web page</button>
      <button type="button" className="chip-btn" onClick={() => run(() => downloadStagePicture(within.current ?? document, 'png', name))}><ImageIcon size={14} aria-hidden="true" /> Save picture</button>
      <button type="button" className="chip-btn" onClick={() => run(() => downloadStagePicture(within.current ?? document, 'svg', name))}><Download size={14} aria-hidden="true" /> SVG</button>
      {error && <span className="hint warn" role="alert">{error}</span>}
    </div>
  )
}
