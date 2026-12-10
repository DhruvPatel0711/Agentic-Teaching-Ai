import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'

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
  for (const m of text.matchAll(/(?:[^.!?;:\n]|[.](?=\S))+(?:[.!?]+["'”’)\]]*(?=\s|$)|[;:]|\n|$)\s*/g)) {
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

// ---- which voice: natural (Kokoro, offline on this computer) or the browser's own -----------------

export type VoiceStatus = { available: boolean; voices: { id: string; label: string }[] }
export type VoicePref = { engine: 'natural' | 'browser'; voice: string }
const PREF_KEY = 'voice-pref'
let pref: VoicePref = (() => {
  try {
    return { engine: 'natural', voice: 'af_heart', ...JSON.parse(localStorage.getItem(PREF_KEY) ?? '{}') }
  } catch {
    return { engine: 'natural', voice: 'af_heart' }
  }
})()
let status: VoiceStatus | null = null
let statusLoading = false
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn) } }

function loadStatus() {
  if (status || statusLoading || typeof fetch === 'undefined') return
  statusLoading = true
  fetch('/api/tts/status').then((r) => (r.ok ? r.json() : null)).then((d) => { status = d ?? { available: false, voices: [] } }).catch(() => { status = { available: false, voices: [] } }).finally(() => { statusLoading = false; emit() })
}

export function setVoicePref(next: Partial<VoicePref>) {
  pref = { ...pref, ...next }
  try { localStorage.setItem(PREF_KEY, JSON.stringify(pref)) } catch { /* private mode: the choice lasts until reload */ }
  emit()
}

/** The chosen voice and whether the natural one is installed; the page shows a picker only when it is. */
export function useVoicePref() {
  useEffect(loadStatus, [])
  const current = useSyncExternalStore(subscribe, () => pref)
  const st = useSyncExternalStore(subscribe, () => status)
  return { pref: current, status: st, natural: !!st?.available && current.engine === 'natural' }
}

/** Sentences grouped to about 200 characters, so the first sound comes quickly and later groups are made while it plays. */
export function groups(text: string, size = 200): { start: number; end: number }[] {
  const parts = chunks(text)
  const out: { start: number; end: number }[] = []
  for (const c of parts) {
    const end = c.start + c.text.length
    const last = out[out.length - 1]
    if (last && end - last.start <= size) last.end = end
    else out.push({ start: c.start, end })
  }
  return out
}

/** Where in a spoken group a moment falls (the start of that word): proportional to the letters, spaces counting as nothing. */
export function charAt(text: string, fraction: number): number {
  const total = text.replace(/\s/g, '').length
  const target = fraction * total
  let seen = 0
  let at = Math.max(0, text.length - 1)
  for (let i = 0; i < text.length; i++) {
    if (!/\s/.test(text[i])) seen++
    if (seen >= target) { at = i; break }
  }
  while (at > 0 && !/\s/.test(text[at - 1])) at-- // a word is marked from its first letter
  return at
}

// A diagram drawn by Aurora's MCP server carries its narration already spoken, one clip per step,
// in Aurora's own voice. While such clips are set, they are the only voice: the browser's never
// stands in, and a step without a clip stays silent for its reading time.
let baked: ReadonlyMap<string, string> | null = null
export function setBakedVoice(clips: Record<string, string> | null) {
  baked = clips ? new Map(Object.entries(clips)) : null
}

/**
 * Reads text aloud, one group at a time. With the natural voice each group is made by the server
 * while the one before plays; with the browser's voice, sentence by sentence so punctuation can
 * shape pitch and pauses. Cancelling never counts as "finished": each call carries a ticket and
 * only the latest may report back.
 */
export function useVoice() {
  const { pref: choice, natural } = useVoicePref()
  const browser = voiceAvailable()
  const clips = baked
  const supported = clips ? true : browser || natural
  const ticket = useRef(0)
  const audio = useRef<HTMLAudioElement | null>(null)
  const urls = useRef<string[]>([])
  const frame = useRef(0)
  const [speaking, setSpeaking] = useState(false)
  const [at, setAt] = useState(-1)

  const cancel = useCallback(() => {
    ticket.current++
    cancelAnimationFrame(frame.current)
    audio.current?.pause()
    audio.current = null
    urls.current.forEach((u) => URL.revokeObjectURL(u))
    urls.current = []
    if (voiceAvailable()) window.speechSynthesis.cancel()
    setSpeaking(false)
    setAt(-1)
  }, [])

  const speakBrowser = useCallback(({ text, rate, onWord, onEnd }: Speak, mine: number, offset = 0) => {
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
        setAt(offset + c.start + e.charIndex)
        onWord?.(offset + c.start + e.charIndex)
      }
      const next = () => { if (mine === ticket.current) setTimeout(() => run(i + 1), c.pause / rate) }
      u.onend = next
      u.onerror = () => finish()
      window.speechSynthesis.speak(u)
    }
    run(0)
  }, [])

  const speakNatural = useCallback(({ text, rate, onWord, onEnd }: Speak, mine: number) => {
    const parts = groups(text)
    const made = new Map<number, Promise<string>>()
    const make = (i: number) => {
      if (!made.has(i) && parts[i]) {
        const g = parts[i]
        made.set(i, fetch('/api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: text.slice(g.start, g.end), voice: choice.voice, speed: Math.min(2, Math.max(0.6, rate)) }) })
          .then((r) => (r.ok ? r.blob() : Promise.reject(new Error('voice failed'))))
          .then((b) => { const u = URL.createObjectURL(b); urls.current.push(u); return u }))
      }
      return made.get(i)
    }
    const finish = () => {
      if (mine !== ticket.current) return
      setSpeaking(false)
      setAt(-1)
      onEnd?.()
    }
    const run = async (i: number) => {
      if (mine !== ticket.current) return
      const g = parts[i]
      if (!g) return finish()
      let url: string
      try {
        url = (await make(i))!
      } catch {
        // the server voice failed: carry on with the browser's own from here
        if (browser && mine === ticket.current) speakBrowser({ text: text.slice(g.start), rate, onWord, onEnd }, mine, g.start)
        else finish()
        return
      }
      if (mine !== ticket.current) return
      void make(i + 1)
      const el = new Audio(url)
      audio.current = el
      const slice = text.slice(g.start, g.end)
      const tick = () => {
        if (mine !== ticket.current) return
        if (el.duration > 0) {
          const index = g.start + charAt(slice, el.currentTime / el.duration)
          setAt(index)
          onWord?.(index)
        }
        frame.current = requestAnimationFrame(tick)
      }
      el.onplay = () => { if (mine === ticket.current) { setSpeaking(true); frame.current = requestAnimationFrame(tick) } }
      el.onended = () => { cancelAnimationFrame(frame.current); if (mine === ticket.current) setTimeout(() => void run(i + 1), 120 / rate) }
      el.onerror = () => finish()
      el.play().catch(() => finish()) // the page may not play sound until the learner has touched it
    }
    void run(0)
  }, [browser, choice.voice, speakBrowser])

  const speakBaked = useCallback(({ text, rate, onWord, onEnd }: Speak, mine: number) => {
    const finish = () => {
      if (mine !== ticket.current) return
      cancelAnimationFrame(frame.current)
      setSpeaking(false)
      setAt(-1)
      onEnd?.()
    }
    const url = clips?.get(text)
    if (!url) {
      window.setTimeout(finish, (text.split(/\s+/).length * 350) / rate) // no clip: silent, for the time it takes to read
      return
    }
    const el = new Audio(url)
    el.playbackRate = rate
    audio.current = el
    const tick = () => {
      if (mine !== ticket.current) return
      if (el.duration > 0) {
        const index = charAt(text, el.currentTime / el.duration)
        setAt(index)
        onWord?.(index)
      }
      frame.current = requestAnimationFrame(tick)
    }
    el.onplay = () => { if (mine === ticket.current) { setSpeaking(true); frame.current = requestAnimationFrame(tick) } }
    el.onended = finish
    el.onerror = finish
    el.play().catch(finish) // the page may not play sound until the learner has touched it
  }, [clips])

  const speak = useCallback((args: Speak) => {
    if (!supported) return
    const mine = ++ticket.current
    cancelAnimationFrame(frame.current)
    audio.current?.pause()
    if (voiceAvailable()) window.speechSynthesis.cancel()
    if (clips) speakBaked(args, mine)
    else if (natural) speakNatural(args, mine)
    else speakBrowser(args, mine)
  }, [supported, clips, natural, speakBaked, speakNatural, speakBrowser])

  useEffect(() => cancel, [cancel]) // never leave a voice talking on a closed page

  /** Ask the server to make the first words ahead of time (it keeps them), so playing them starts at once. */
  const prepare = useCallback((text: string, rate: number) => {
    const g = natural && !clips ? groups(text)[0] : undefined
    if (!g) return
    void fetch('/api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: text.slice(g.start, g.end), voice: choice.voice, speed: Math.min(2, Math.max(0.6, rate)) }) }).catch(() => {})
  }, [natural, clips, choice.voice])

  return { supported, speaking, at, speak, cancel, prepare }
}
