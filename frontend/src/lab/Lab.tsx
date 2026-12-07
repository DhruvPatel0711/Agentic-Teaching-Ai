import { useMemo, useRef, useState } from 'react'
import type { Scene } from '../engine/schema/types.generated'
import { validateScene, type ValidationIssue } from '../engine/validate/validate'
import { LAB_SCENES, type LabSceneName } from './scenes'
import { SceneBody } from './SceneBody'
import { ShareBar } from './ShareBar'

/** The visual lab: a scene file drives everything on this page. */
export function Lab({ name = 'queueing' }: { name?: LabSceneName }) {
  const mainRef = useRef<HTMLElement>(null)
  const STARTING_SOURCE = useMemo(() => JSON.stringify(LAB_SCENES[name].scene, null, 2), [name])
  const first = validateScene(LAB_SCENES[name].scene)
  const [scene, setScene] = useState<Scene>(() => {
    if (!first.ok) throw new Error('The built-in scene is invalid: ' + JSON.stringify(first.issues))
    return first.scene
  })
  const [source, setSource] = useState(STARTING_SOURCE)
  const [issues, setIssues] = useState<ValidationIssue[]>(first.issues)
  const [applied, setApplied] = useState<'none' | 'ok' | 'rejected'>('none')

  const apply = () => {
    const result = validateScene(source)
    setIssues(result.issues)
    if (result.ok) {
      setScene(result.scene)
      setApplied('ok')
    } else {
      setApplied('rejected') // keep showing the last good scene
    }
  }

  return (
    <main className="lab" ref={mainRef}>
      <header>
        <div className="lab-nav">
          <a href="#/" className="back">← Back to chat</a>
          <a href="#/gallery" className="back">All scenes</a>
          <label className="scene-pick">
            Scene
            <select value={name} onChange={(e) => { location.hash = LAB_SCENES[e.target.value as LabSceneName].href }}>
              {(Object.keys(LAB_SCENES) as LabSceneName[]).map((k) => (
                <option key={k} value={k}>{LAB_SCENES[k].label}</option>
              ))}
            </select>
          </label>
        </div>
        <h1>{scene.metadata.title}</h1>
        {scene.metadata.objectives && (
          <ul className="objectives">
            {scene.metadata.objectives.map((o) => (
              <li key={o}>{o}</li>
            ))}
          </ul>
        )}
      </header>

      <ShareBar scene={scene} within={mainRef} />
      <SceneBody scene={scene} />

      <details className="editor">
        <summary>Scene file: edit it and apply</summary>
        <p className="hint">
          Everything above is drawn from this JSON. Break something and the checker will say where.
          A rejected scene never replaces the one on screen.
        </p>
        <textarea value={source} onChange={(e) => setSource(e.target.value)} spellCheck={false} rows={18} aria-label="Scene JSON" />
        <div className="editor-actions">
          <button type="button" onClick={apply}>Check and apply</button>
          <button type="button" className="secondary" onClick={() => { setSource(STARTING_SOURCE); setIssues([]); setApplied('none') }}>
            Restore original
          </button>
          {applied === 'ok' && <span className="ok-note">Applied.</span>}
          {applied === 'rejected' && <span className="warn-note">Rejected: fix the errors below.</span>}
        </div>
        <ul className="issues" aria-label="Checker results">
          {issues.map((i, n) => (
            <li key={n} className={i.severity}>
              <code>{i.code}</code> <span className="path">{i.path}</span>
              <div>{i.message}</div>
              {i.suggestion && <div className="hint">{i.suggestion}</div>}
            </li>
          ))}
          {issues.length === 0 && applied !== 'none' && <li className="ok">No problems found.</li>}
        </ul>
      </details>
    </main>
  )
}
