import { useEffect, useRef, type ReactNode } from 'react'
import type { LessonPlayer, PlayerState } from '../engine/lesson/lesson'
import type { Scene } from '../engine/schema/types.generated'
import type { VariableStore } from '../engine/variables/store'
import { Inspector } from './Inspector'
import { CaptionBar, ControlBar, ExplainPanel, Hud, Legend, Timeline, useFullscreen } from './Player'
import { usePlayback } from './playback'
import { SceneView, type PacketSource } from './SceneView'

/** A lesson laid out like a video player: stage, timeline and controls on the left, the explanation beside it. */
export function LessonLayout({
  scene, store, lesson, state, packets, visible, selected, onSelect, hasStage, mainPanels, sidePanels, resumeKey, active = true,
}: {
  scene: Scene
  store: VariableStore
  lesson: LessonPlayer
  state: PlayerState
  packets: PacketSource
  visible: ReadonlySet<string> | null
  selected: string | null
  onSelect: (id: string | null) => void
  hasStage: boolean
  mainPanels: ReactNode
  sidePanels: ReactNode
  resumeKey?: string
  active?: boolean
}) {
  const box = useRef<HTMLDivElement>(null)
  const playback = usePlayback(lesson, state)
  const fullscreen = useFullscreen(box)
  const { pause } = playback
  useEffect(() => { if (!active) pause() }, [active, pause]) // off screen on a board: stop talking
  const on = (id: string) => visible === null || visible.has(id)

  // Reopening a conversation continues the lesson at the step the learner reached.
  useEffect(() => {
    const saved = resumeKey ? Number(localStorage.getItem(resumeKey)) : 0
    if (saved > 0) lesson.goTo(saved)
  }, [lesson, resumeKey])
  useEffect(() => {
    if (resumeKey && state.index > 0) localStorage.setItem(resumeKey, String(state.index))
  }, [resumeKey, state.index])

  // Keys: Space plays or pauses, arrows change scene, F full screen, M voice, C captions.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      const tag = t?.tagName
      // typing anywhere (a field, or a rich-text note on a board beside this lesson) is never a shortcut
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t?.isContentEditable || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === 'ArrowRight') lesson.next()
      else if (e.key === 'ArrowLeft') lesson.back()
      else if (e.key === ' ' && tag !== 'BUTTON' && t?.getAttribute('role') !== 'button') {
        e.preventDefault()
        playback.toggle()
      } else if (e.key === 'f' || e.key === 'F') fullscreen.toggle()
      else if ((e.key === 'm' || e.key === 'M') && playback.voice.supported) playback.setMuted(!playback.muted)
      else if (e.key === 'c' || e.key === 'C') playback.setCaptions(!playback.captions)
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  })

  // connector tags: only those this step is about, and every one on the last step
  const hl = state.highlight?.ids ?? new Set<string>()
  const tagged = state.index >= state.total - 1
    ? null
    : new Set((scene.relations ?? []).filter((r) => hl.has(r.id) || state.flows.some((f) => f.connector === r.id) || (hl.has(r.source) && hl.has(r.target))).map((r) => r.id))

  return (
    <div className="player-host">
    <div className="player-layout">
      <div className="player-main">
        <div className={`player-stage${fullscreen.on ? ' is-full' : ''}`} ref={box}>
          {hasStage ? (
            <SceneView scene={scene} store={store} packets={packets} visible={visible} highlight={state.highlight} selected={selected} onSelect={onSelect} camera={state.camera} notes={state.notes} tagged={tagged}>
              <Hud scene={scene} store={store} on={on} />
              <Legend scene={scene} />
              {playback.captions && <CaptionBar text={state.narration} at={playback.voice.at} />}
            </SceneView>
          ) : (
            <div className="stage-panels">
              {mainPanels}
              {playback.captions && <CaptionBar text={state.narration} at={playback.voice.at} />}
            </div>
          )}
          <Timeline scene={scene} lesson={lesson} state={state} playback={playback} />
          <ControlBar lesson={lesson} state={state} playback={playback} fullscreen={fullscreen} />
        </div>
        {hasStage && <Inspector scene={scene} store={store} selected={visible && selected && !visible.has(selected) ? null : selected} onClose={() => onSelect(null)} />}
        {hasStage && mainPanels}
      </div>
      <aside className="player-side">
        <ExplainPanel scene={scene} lesson={lesson} state={state} playback={playback} />
        {sidePanels}
      </aside>
    </div>
    </div>
  )
}
