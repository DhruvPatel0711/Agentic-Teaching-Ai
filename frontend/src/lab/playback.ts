import { useCallback, useEffect, useRef, useState } from 'react'
import type { LessonPlayer, PlayerState } from '../engine/lesson/lesson'
import { useVoice } from './voice'

const WORDS_PER_SECOND = 2.6 // a calm reading pace, used when nothing is spoken
const PAUSE_BETWEEN = 600 // ms between one step and the next in guided mode

/** How long a step stays up without a voice: its own `seconds`, or from the length of its words. */
export function stepSeconds(narration: string, seconds?: number): number {
  if (seconds) return seconds
  const words = narration.trim().split(/\s+/).filter(Boolean).length
  return Math.max(4, words / WORDS_PER_SECOND)
}

export const SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const

/**
 * Plays a lesson like a video: narrate a step (or wait for its reading time), then move on.
 * Pause stops everything where it is; the voice can be muted, captions shown, speed changed.
 */
export function usePlayback(lesson: LessonPlayer, state: PlayerState) {
  const voice = useVoice()
  const [playing, setPlaying] = useState(false)
  const [guided, setGuided] = useState(true)
  const [muted, setMuted] = useState(false)
  const [captions, setCaptions] = useState(false)
  const [speed, setSpeed] = useState<number>(1)
  const [progress, setProgress] = useState(0)
  // the step whose narration has played to its end; stopping there keeps its bar full
  const [heard, setHeard] = useState<number | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const speaks = voice.supported && !muted

  // Cues (highlights and packets that wait for their words) only make sense while a voice reads.
  useEffect(() => {
    lesson.setCues(playing && speaks)
  }, [lesson, playing, speaks])

  const advance = useCallback(() => {
    lesson.finishCues()
    setHeard(state.index)
    if (!guided || state.atEnd) {
      setPlaying(false)
      return
    }
    timer.current = window.setTimeout(() => lesson.next(), PAUSE_BETWEEN / speed)
  }, [lesson, guided, state.atEnd, state.index, speed])

  // One run of the effect is one step being played; leaving the step (or pausing) ends it.
  useEffect(() => {
    window.clearTimeout(timer.current)
    voice.cancel()
    setProgress(0)
    if (!playing) return
    setHeard(null) // playing the step again starts its bar again
    if (speaks) {
      voice.speak({
        text: state.narration,
        rate: speed,
        onWord: (i) => {
          setProgress(Math.min(1, i / Math.max(1, state.narration.length)))
          const low = state.narration.toLowerCase()
          for (const c of lesson.cuePhrases()) {
            const at = low.indexOf(c.trim().toLowerCase())
            if (at >= 0 && at <= i) lesson.reachCue(c)
          }
        },
        onEnd: () => {
          setProgress(1)
          advance()
        },
      })
      return () => voice.cancel()
    }
    const total = (stepSeconds(state.narration, state.seconds) / speed) * 1000
    const start = performance.now()
    let raf = 0
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / total)
      setProgress(t)
      if (t < 1) raf = requestAnimationFrame(tick)
      else advance()
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
    // a new step, a changed pace or pressing play starts the step again; the callbacks are stable enough not to matter
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, state.index, speaks, speed, guided])

  // Have this step's first words (before Play) and the next step's made ahead, so nothing waits on the voice.
  const { prepare } = voice
  useEffect(() => {
    if (muted) return
    if (!playing) prepare(state.narration, speed)
    const next = lesson.scene.timeline?.steps[state.index + 1]?.narration
    if (next) prepare(next, speed)
  }, [lesson, state.index, state.narration, speed, muted, playing, prepare])

  useEffect(() => () => window.clearTimeout(timer.current), [])
  useEffect(() => setHeard(null), [state.index])

  const toggle = useCallback(() => {
    setPlaying((p) => {
      // pressing play at the very end starts the lesson again
      if (!p && state.atEnd) lesson.goTo(0)
      return !p
    })
  }, [lesson, state.atEnd])

  const restart = useCallback(() => {
    lesson.goTo(0, true)
    setPlaying(true)
  }, [lesson])

  const pause = useCallback(() => setPlaying(false), [])
  return { playing, guided, muted, captions, speed, progress: heard === state.index ? 1 : progress, heard: heard === state.index, voice, speaks, toggle, restart, setGuided, setMuted, setCaptions, setSpeed, pause }
}
