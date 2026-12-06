import { useCallback, useEffect, useRef, useState } from 'react'

export const voiceAvailable = () =>
  typeof window !== 'undefined' && !!window.speechSynthesis && typeof SpeechSynthesisUtterance !== 'undefined'

export interface Speak {
  text: string
  rate: number
  onWord?: (charIndex: number) => void
  onEnd?: () => void
}

/**
 * The browser's own voice, one sentence block at a time. Cancelling never counts as "finished":
 * each utterance carries a ticket and only the latest ticket may report back.
 */
export function useVoice() {
  const supported = voiceAvailable()
  const ticket = useRef(0)
  const [speaking, setSpeaking] = useState(false)
  const [at, setAt] = useState(-1)

  const cancel = useCallback(() => {
    ticket.current++
    if (voiceAvailable()) window.speechSynthesis.cancel()
    setSpeaking(false)
    setAt(-1)
  }, [])

  const speak = useCallback(({ text, rate, onWord, onEnd }: Speak) => {
    if (!voiceAvailable()) return
    const mine = ++ticket.current
    window.speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance(text)
    u.rate = rate
    u.onstart = () => mine === ticket.current && setSpeaking(true)
    u.onboundary = (e) => {
      if (mine !== ticket.current) return
      setAt(e.charIndex)
      onWord?.(e.charIndex)
    }
    const done = () => {
      if (mine !== ticket.current) return
      setSpeaking(false)
      setAt(-1)
      onEnd?.()
    }
    u.onend = done
    u.onerror = done
    window.speechSynthesis.speak(u)
  }, [])

  useEffect(() => cancel, [cancel]) // never leave a voice talking on a closed page

  return { supported, speaking, at, speak, cancel }
}
