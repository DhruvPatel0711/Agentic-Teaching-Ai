import { useCallback, useEffect, useRef, useState } from 'react'

const available = () =>
  typeof window !== 'undefined' && !!window.speechSynthesis && typeof SpeechSynthesisUtterance !== 'undefined'

/**
 * Reads text aloud with the browser's built-in voice. Off until the learner turns it on, so a
 * page never starts talking by surprise. When on, each new text is read as it appears.
 */
export function useNarration(text: string, hooks?: { onWord?: (charIndex: number) => void; onDone?: () => void }) {
  const supported = available()
  const [enabled, setEnabled] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [at, setAt] = useState(-1) // character the voice has reached, -1 when not speaking
  const hookRef = useRef(hooks)
  useEffect(() => {
    hookRef.current = hooks
  })

  const stop = useCallback(() => {
    if (available()) window.speechSynthesis.cancel()
    setSpeaking(false)
    setAt(-1)
  }, [])

  const speak = useCallback(() => {
    if (!supported || !text) return
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.onstart = () => setSpeaking(true)
    utterance.onboundary = (e) => {
      setAt(e.charIndex)
      hookRef.current?.onWord?.(e.charIndex)
    }
    const finish = () => {
      setSpeaking(false)
      setAt(-1)
      hookRef.current?.onDone?.()
    }
    utterance.onend = finish
    utterance.onerror = finish
    window.speechSynthesis.speak(utterance)
  }, [supported, text])

  useEffect(() => {
    if (!enabled) return
    speak()
    return stop
  }, [enabled, speak, stop])

  useEffect(
    () => () => {
      if (available()) window.speechSynthesis.cancel() // never leave a voice talking on a closed page
    },
    [],
  )

  return { supported, enabled, setEnabled, speaking, speak, stop, at }
}
