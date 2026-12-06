import { useCallback, useEffect, useState } from 'react'

const available = () =>
  typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined'

/**
 * Reads text aloud with the browser's built-in voice. Off until the learner turns it on, so a
 * page never starts talking by surprise. When on, each new text is read as it appears.
 */
export function useNarration(text: string) {
  const supported = available()
  const [enabled, setEnabled] = useState(false)
  const [speaking, setSpeaking] = useState(false)

  const stop = useCallback(() => {
    if (supported) speechSynthesis.cancel()
    setSpeaking(false)
  }, [supported])

  const speak = useCallback(() => {
    if (!supported || !text) return
    speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.onstart = () => setSpeaking(true)
    utterance.onend = () => setSpeaking(false)
    utterance.onerror = () => setSpeaking(false)
    speechSynthesis.speak(utterance)
  }, [supported, text])

  useEffect(() => {
    if (!enabled) return
    speak()
    return stop
  }, [enabled, speak, stop])

  useEffect(
    () => () => {
      if (available()) speechSynthesis.cancel() // never leave a voice talking on a closed page
    },
    [],
  )

  return { supported, enabled, setEnabled, speaking, speak, stop }
}
