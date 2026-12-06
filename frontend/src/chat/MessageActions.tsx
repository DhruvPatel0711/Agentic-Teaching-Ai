import { Check, Copy, RefreshCw, Sparkles, Volume2, VolumeX } from 'lucide-react'
import { useState } from 'react'
import { bestVoice } from '../lab/voice'
import { IconButton } from '../ui/IconButton'
import { spokenText } from './spoken'

const canSpeak = () => typeof window !== 'undefined' && !!window.speechSynthesis && typeof SpeechSynthesisUtterance !== 'undefined'

/** Small actions under an answer: copy it, hear it, or ask for it as an interactive visual. */
export function MessageActions({ text, canShow, onShow, onAsk, busy }: { text: string; canShow: boolean; onShow: () => void; onAsk: (text: string) => void; busy: boolean }) {
  const [copied, setCopied] = useState(false)
  const [speaking, setSpeaking] = useState(false)

  const copy = () => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    })
  }
  const speak = () => {
    window.speechSynthesis.cancel()
    if (speaking) return setSpeaking(false)
    const u = new SpeechSynthesisUtterance(spokenText(text))
    const voice = bestVoice()
    if (voice) u.voice = voice
    u.onend = u.onerror = () => setSpeaking(false)
    setSpeaking(true)
    window.speechSynthesis.speak(u)
  }

  return (
    <div className="actions-row" role="group" aria-label="Answer actions">
      <IconButton icon={copied ? Check : Copy} label={copied ? 'Copied' : 'Copy the answer'} onClick={copy} />
      {canSpeak() && <IconButton icon={speaking ? VolumeX : Volume2} label={speaking ? 'Stop reading' : 'Read aloud'} pressed={speaking} onClick={speak} />}
      <IconButton icon={RefreshCw} label="Answer again differently" onClick={() => !busy && onAsk('Answer that again, differently: a fresh explanation with a new example.')} />
      <button type="button" className="chip-btn" disabled={busy} onClick={() => onAsk('Explain that more simply, as if I were new to it.')}>Simpler</button>
      <button type="button" className="chip-btn" disabled={busy} onClick={() => onAsk('Go deeper on that: the details and the why behind it.')}>Go deeper</button>
      {canShow && (
        <button type="button" className="chip-btn" disabled={busy} onClick={onShow}>
          <Sparkles size={14} aria-hidden="true" /> Show as a visual
        </button>
      )}
    </div>
  )
}
