// The player as an MCP App view: a chat (Claude Desktop, claude.ai) shows it inline when Claude
// draws with Aurora's MCP server. The scene arrives in the tool result, is checked with the same
// rules as the app, and plays here: steps, narration, turning.
import './storage-shim'
import { App, PostMessageTransport, applyDocumentTheme } from '@modelcontextprotocol/ext-apps'
import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/instrument-sans'
import '@fontsource-variable/newsreader'
import '../index.css'
import type { Scene } from '../engine/schema/types.generated'
import { validateScene } from '../engine/validate/validate'
import { SceneBody } from '../lab/SceneBody'
import { setBakedVoice } from '../lab/voice'

function View() {
  const [scene, setScene] = useState<Scene | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  useEffect(() => {
    const app = new App({ name: 'Aurora', version: '0.2.0' })
    // the scene is what Claude sent (the tool's input), so the result need not repeat it into
    // Claude's context; it plays once the server has accepted it
    let sent: unknown = null
    app.ontoolinput = (input) => {
      sent = (input.arguments as { scene?: unknown } | undefined)?.scene ?? null
    }
    app.ontoolresult = (result) => {
      if (result.isError || !sent) return // refused: Claude reads the problems and draws again
      // the narration, spoken in Aurora's voice, rides in the result's metadata (not shown to Claude)
      setBakedVoice(((result._meta as Record<string, unknown> | undefined)?.['aurora/voice'] as Record<string, string> | undefined) ?? {})
      const check = validateScene(sent)
      if (check.ok) setScene(sent as Scene)
      else setProblem('This scene did not pass the check, so it was not drawn.')
    }
    const theme = (t?: 'light' | 'dark') => {
      if (!t) return
      applyDocumentTheme(t)
      document.documentElement.dataset.theme = t
    }
    app.onhostcontextchanged = (ctx) => theme(ctx.theme)
    // the chat's first theme comes with the handshake, not as a change
    void app.connect(new PostMessageTransport(window.parent, window.parent)).then(() => theme(app.getHostContext()?.theme))
  }, [])
  if (problem) return <p role="alert" className="shared">{problem}</p>
  if (!scene) return <p className="shared muted">Drawing…</p>
  return (
    <main className="shared embedded">
      <SceneBody scene={scene} />
    </main>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <View />
  </StrictMode>,
)
