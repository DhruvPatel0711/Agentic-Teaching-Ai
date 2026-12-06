import { Check, Copy, Sparkles, Volume2, VolumeX } from 'lucide-react'
import { useState } from 'react'
import { IconButton } from '../ui/IconButton'
import { spokenText } from './spoken'

const canSpeak = () => typeof window !== 'undefined' && !!window.speechSynthesis && typeof SpeechSynthesisUtterance !== 'undefined'

/** Small actions under an answer: copy it, hear it, or ask for it as an interactive visual. */
export function MessageActions({ text, canShow, onShow, busy }: { text: string; canShow: boolean; onShow: () => void; busy: boolean }) {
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
    u.onend = u.onerror = () => setSpeaking(false)
    setSpeaking(true)
    window.speechSynthesis.speak(u)
  }

  return (
    <div className="actions-row" role="group" aria-label="Answer actions">
      <IconButton icon={copied ? Check : Copy} label={copied ? 'Copied' : 'Copy the answer'} onClick={copy} />
      {canSpeak() && <IconButton icon={speaking ? VolumeX : Volume2} label={speaking ? 'Stop reading' : 'Read aloud'} pressed={speaking} onClick={speak} />}
      {canShow && (
        <button type="button" className="chip-btn" disabled={busy} onClick={onShow}>
          <Sparkles size={14} aria-hidden="true" /> Show as a visual
        </button>
      )}
    </div>
  )
}
