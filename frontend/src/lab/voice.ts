import { useCallback, useEffect, useRef, useState } from 'react'

export const voiceAvailable = () =>
  typeof window !== 'undefined' && !!window.speechSynthesis && typeof SpeechSynthesisUtterance !== 'undefined'

export interface Speak {
  text: string
  rate: number
  onWord?: (charIndex: number) => void
  onEnd?: () => void
}

/** The most natural English voice installed: neural ("Natural", "Online") voices beat the old robotic ones. */
export function bestVoice(): SpeechSynthesisVoice | undefined {
  const score = (v: SpeechSynthesisVoice) =>
    (/^en/i.test(v.lang) ? 10 : 0) + (/natural/i.test(v.name) ? 6 : 0) + (/neural|online/i.test(v.name) ? 4 : 0) +
    (/google/i.test(v.name) ? 2 : 0) + (/en-(US|GB)/i.test(v.lang) ? 1 : 0) + (v.localService ? 0 : 1)
  return [...window.speechSynthesis.getVoices()].sort((a, b) => score(b) - score(a))[0]
}

interface Chunk { text: string; start: number; last: boolean; pitch: number; pause: number }

/** Cut text at sentence ends and long clauses; the ending punctuation decides pitch and the pause after. */
export function chunks(text: string): Chunk[] {
  const out: Chunk[] = []
  for (const m of text.matchAll(/(?:[^.!?;:\n]|[.](?=\S))+(?:[.!?]+(?=\s|$)|[;:]|\n|$)\s*/g)) {
    const sentence = m[0]
    const end = sentence.trim().slice(-1)
    const parts = sentence.length > 90 ? sentence.split(/(?<=,)\s+/) : [sentence]
    let at = m.index
    parts.forEach((part, i) => {
      const last = i === parts.length - 1
      const q = /\?/.test(end), ex = end === '!'
      out.push({
        text: part, start: at, last,
        pitch: last ? (q ? 1.12 : ex ? 1.06 : 0.97) : 1.03, // questions lift, statements settle, clauses hang
        pause: last ? (end === ':' || end === ';' ? 120 : 220) : 90,
      })
      at += part.length + (last ? 0 : 1)
    })
  }
  return out.filter((c) => c.text.trim())
}

/**
 * The browser's own voice, a sentence at a time so punctuation can shape pitch and pauses.
 * Cancelling never counts as "finished": each call carries a ticket and only the latest may report back.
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
    const parts = chunks(text)
    const voice = bestVoice()
    const finish = () => {
      if (mine !== ticket.current) return
      setSpeaking(false)
      setAt(-1)
      onEnd?.()
    }
    const run = (i: number) => {
      if (mine !== ticket.current) return
      const c = parts[i]
      if (!c) return finish()
      const u = new SpeechSynthesisUtterance(c.text)
      if (voice) u.voice = voice
      u.rate = rate * (c.last ? 0.97 : 1.02)
      u.pitch = c.pitch
      u.onstart = () => mine === ticket.current && setSpeaking(true)
      u.onboundary = (e) => {
        if (mine !== ticket.current) return
        setAt(c.start + e.charIndex)
        onWord?.(c.start + e.charIndex)
      }
      const next = () => { if (mine === ticket.current) setTimeout(() => run(i + 1), c.pause / rate) }
      u.onend = next
      u.onerror = () => finish()
      window.speechSynthesis.speak(u)
    }
    run(0)
  }, [])

  useEffect(() => cancel, [cancel]) // never leave a voice talking on a closed page

  return { supported, speaking, at, speak, cancel }
}
