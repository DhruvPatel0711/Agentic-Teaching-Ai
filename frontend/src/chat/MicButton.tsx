import { Mic, Square } from 'lucide-react'
import { useRef, useState } from 'react'

async function transcribe(blob: Blob): Promise<string> {
  const body = new FormData()
  body.set('file', blob, 'speech.webm')
  const r = await fetch('/api/transcribe', { method: 'POST', body })
  if (!r.ok) {
    const detail = (await r.json().catch(() => null))?.detail
    throw new Error(typeof detail === 'string' ? detail : `speech recognition failed (${r.status})`)
  }
  return (await r.json()).text as string
}

const supported = () =>
  typeof window !== 'undefined' && typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia

/** Speak instead of typing: press to start, press again to stop; the words go into the message box. */
export function MicButton({ onText, disabled }: { onText: (text: string) => void; disabled?: boolean }) {
  const [state, setState] = useState<'idle' | 'recording' | 'working'>('idle')
  const [error, setError] = useState<string | null>(null)
  const recorder = useRef<MediaRecorder | null>(null)
  if (!supported()) return null

  const start = async () => {
    setError(null)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const chunks: Blob[] = []
      const rec = new MediaRecorder(stream)
      rec.ondataavailable = (e) => chunks.push(e.data)
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop()) // release the microphone at once
        setState('working')
        try {
          const text = await transcribe(new Blob(chunks, { type: rec.mimeType || 'audio/webm' }))
          if (text) onText(text)
          else setError('I did not hear anything. Try again.')
        } catch (e) {
          setError(e instanceof Error ? e.message : 'Speech recognition failed.')
        }
        setState('idle')
      }
      recorder.current = rec
      rec.start()
      setState('recording')
    } catch {
      setError('The microphone is not available. Allow it in the browser, or type instead.')
      setState('idle')
    }
  }
  const stop = () => recorder.current?.state === 'recording' && recorder.current.stop()

  return (
    <>
      <button
        type="button"
        className="mic secondary"
        onClick={state === 'recording' ? stop : start}
        disabled={disabled || state === 'working'}
        aria-busy={state === 'working'}
        aria-pressed={state === 'recording'}
      >
        {state === 'recording' ? <Square size={14} aria-hidden="true" /> : <Mic size={16} aria-hidden="true" />}
        <span className="sr-only">{state === 'recording' ? '● Stop' : state === 'working' ? 'Listening…' : 'Speak'}</span>
      </button>
      {error && <span role="alert" className="mic-error">{error}</span>}
    </>
  )
}
