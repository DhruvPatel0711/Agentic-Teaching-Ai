// The standalone player: one HTML file holding the player and one scene, nothing else to load.
// It checks the scene with the same rules as the app before drawing anything it was handed.
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/instrument-sans'
import '@fontsource-variable/newsreader'
import '../index.css'
import { validateScene } from '../engine/validate/validate'
import type { Scene } from '../engine/schema/types.generated'
import { SceneBody } from '../lab/SceneBody'
import { setBakedVoice } from '../lab/voice'

// a page made by Aurora's MCP server carries its narration, spoken in Aurora's voice
const voice = document.getElementById('voice-data')?.textContent
if (voice && !voice.startsWith('__')) setBakedVoice(JSON.parse(voice) as Record<string, string>)

function Shared() {
  const raw = document.getElementById('scene-data')?.textContent ?? ''
  const result = validateScene(raw)
  if (!result.ok) {
    return (
      <main className="shared">
        <p role="alert">This shared scene did not pass the safety check, so it was not opened.</p>
      </main>
    )
  }
  const scene = JSON.parse(raw) as Scene
  return (
    <main className="shared">
      <h1>{scene.metadata.title}</h1>
      <SceneBody scene={scene} resumeKey={`shared:${scene.metadata.title}`} />
      <footer className="shared-foot">Made with Aurora. Press F for full screen, drag the stage to turn it.</footer>
    </main>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Shared />
  </StrictMode>,
)
