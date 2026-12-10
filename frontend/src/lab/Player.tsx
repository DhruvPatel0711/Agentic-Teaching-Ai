// The lesson player: a stage you can turn and zoom, a timeline of scenes, video-style controls,
// and an explanation beside it. Everything here is generic: it reads the scene's steps, their
// kinds, callouts and numbers, never a particular lesson.
import {
  AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Captions, Flag, Lightbulb, ListChecks, Maximize, Minimize, Pause, Play,
  RotateCcw, Volume2, VolumeX, Workflow, Wrench, type LucideIcon,
} from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { rate, formatValue, CATEGORY_SYMBOL } from '../engine/format/format'
import type { LessonPlayer, PlayerState, StepKind } from '../engine/lesson/lesson'
import type { Scene } from '../engine/schema/types.generated'
import type { VariableStore } from '../engine/variables/store'
import { useVariable } from './hooks'
import { SPEEDS, type usePlayback } from './playback'
import { setVoicePref, useVoicePref } from './voice'

type Playback = ReturnType<typeof usePlayback>
type Step = NonNullable<Scene['timeline']>['steps'][number]

const KIND: Record<StepKind, { label: string; icon: LucideIcon }> = {
  setup: { label: 'Setup', icon: Flag },
  concept: { label: 'Concept', icon: Lightbulb },
  flow: { label: 'Flow', icon: Workflow },
  problem: { label: 'Problem', icon: AlertTriangle },
  fix: { label: 'Fix', icon: Wrench },
  result: { label: 'Result', icon: CheckCircle2 },
  recap: { label: 'Recap', icon: ListChecks },
}
const kindOf = (s?: Step) => KIND[s?.kind ?? 'concept']
const short = (s: string, n = 14) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

/** Full screen for one element: a page-filling overlay that always works, plus the browser's own full screen when it allows it. */
export function useFullscreen(ref: React.RefObject<HTMLElement | null>) {
  const [on, setOn] = useState(false)
  useEffect(() => {
    // The browser left its full screen (Esc): leave the overlay too.
    const change = () => { if (!document.fullscreenElement) setOn(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOn(false) }
    document.addEventListener('fullscreenchange', change)
    addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('fullscreenchange', change)
      removeEventListener('keydown', esc)
    }
  }, [ref])
  const toggle = () => {
    if (on) {
      setOn(false)
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    } else {
      setOn(true)
      void ref.current?.requestFullscreen?.()?.catch(() => {})
    }
  }
  return { on, available: true, toggle }
}

/** Which voice reads the narration. Shown only when the natural voice is installed on this computer. */
function VoicePick() {
  const { pref, status } = useVoicePref()
  if (!status?.available) return null
  const value = pref.engine === 'browser' ? 'browser' : pref.voice
  return (
    <label className="speed-pick" title="Narration voice">
      <span className="sr-only">Narration voice</span>
      <select value={value} aria-label="Voice" onChange={(e) => (e.target.value === 'browser' ? setVoicePref({ engine: 'browser' }) : setVoicePref({ engine: 'natural', voice: e.target.value }))}>
        {status.voices.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
        <option value="browser">Browser voice</option>
      </select>
    </label>
  )
}

// ---- over the stage -----------------------------------------------------------------------------

function HudCard({ card, store }: { card: NonNullable<NonNullable<Scene['overlays']>['metricCards']>[number]; store: VariableStore }) {
  const value = useVariable(store, card.variableRef)
  const r = rate(value, card.thresholds)
  return (
    <div className={`hud-card${r ? ` cat-${r.category}` : ''}`}>
      <span className="hud-label">{card.label}</span>
      <span className="hud-value" aria-label={`${card.label}: ${formatValue(value, card.format, card.precision, card.currency)}`}>
        {formatValue(value, card.format, card.precision, card.currency)}
      </span>
      {r && <span className="hud-rating"><span aria-hidden="true">{CATEGORY_SYMBOL[r.category]}</span> {r.label}</span>}
    </div>
  )
}

/** Numbers drawn on the stage itself, top right, for the cards a scene marks as "hud". */
export function Hud({ scene, store, on }: { scene: Scene; store: VariableStore; on: (id: string) => boolean }) {
  const cards = (scene.overlays?.metricCards ?? []).filter((c) => c.placement === 'hud' && on(c.id))
  if (cards.length === 0) return null
  return <div className="hud">{cards.map((c) => <HudCard key={c.id} card={c} store={store} />)}</div>
}

export function Legend({ scene }: { scene: Scene }) {
  const items = scene.stage?.legend
  if (!items?.length) return null
  return (
    <ul className="legend-stage" aria-label="Legend">
      {items.map((i) => (
        <li key={`${i.tone}${i.label}`}><span className={`swatch tone-${i.tone}`} aria-hidden="true" />{i.label}</li>
      ))}
    </ul>
  )
}

export function CaptionBar({ text, at }: { text: string; at: number }) {
  return (
    <p className="captions" aria-hidden="true">
      {at >= 0 ? <Spoken text={text} at={at} /> : text}
    </p>
  )
}

/** The narration with the word being spoken marked. */
export function Spoken({ text, at }: { text: string; at: number }) {
  const rest = text.slice(at)
  const end = rest.search(/\s/)
  const word = end === -1 ? rest : rest.slice(0, end)
  return (
    <>
      {text.slice(0, at)}
      <mark className="spoken">{word}</mark>
      {rest.slice(word.length)}
    </>
  )
}

// ---- timeline and controls -----------------------------------------------------------------------

export function Timeline({ scene, lesson, state, playback }: { scene: Scene; lesson: LessonPlayer; state: PlayerState; playback: Playback }) {
  const steps = scene.timeline?.steps ?? []
  const current = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    current.current?.scrollIntoView?.({ block: 'nearest', inline: 'center' })
  }, [state.index])
  return (
    <div className="timeline" role="group" aria-label="Go to a step">
      <div className="timeline-bar" aria-hidden="true">
        {steps.map((s, i) => (
          <span key={s.id} className={i < state.index || (i === state.index && playback.heard) ? 'done' : i === state.index ? 'now' : ''}>
            {i === state.index && <i style={{ width: `${Math.round(playback.progress * 100)}%` }} />}
          </span>
        ))}
      </div>
      <ol>
        {steps.map((s, i) => {
          const Icon = kindOf(s).icon
          return (
            <li key={s.id}>
              <button
                ref={i === state.index ? current : undefined}
                type="button"
                className={i === state.index ? `node current${playback.heard ? ' done' : ''}` : i < state.index ? 'node done' : 'node'}
                aria-label={`Go to step ${i + 1}`}
                aria-current={i === state.index ? 'step' : undefined}
                title={s.title ?? `Step ${i + 1}`}
                onClick={() => lesson.goTo(i)}
              >
                <Icon size={14} strokeWidth={1.75} aria-hidden="true" />
              </button>
              <span className="node-label" aria-hidden="true">{i + 1} {short(s.title ?? '')}</span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

export function ControlBar({
  lesson, state, playback, fullscreen,
}: {
  lesson: LessonPlayer
  state: PlayerState
  playback: Playback
  fullscreen: ReturnType<typeof useFullscreen>
}) {
  const { playing, guided, muted, captions, speed, voice } = playback
  return (
    <div className="controls-bar" role="toolbar" aria-label="Lesson controls">
      <button type="button" className="ctl" aria-label="Previous scene" title="Previous scene" onClick={() => lesson.back()} disabled={state.atStart}>
        <ChevronLeft size={16} aria-hidden="true" /> <span className="ctl-text">Previous</span>
      </button>
      <span className="where" aria-hidden="true">{state.index + 1}/{state.total} <b>{short(state.title ?? '', 18)}</b></span>
      <button type="button" className="ctl round" aria-label={playing ? 'Pause' : 'Play'} title={playing ? 'Pause (Space)' : 'Play (Space)'} aria-pressed={playing} onClick={playback.toggle}>
        {playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
      </button>
      <label className="switch" title="Narrate each scene and move on by itself">
        <input type="checkbox" role="switch" checked={guided} onChange={(e) => playback.setGuided(e.target.checked)} />
        <span className="track" aria-hidden="true"><span /></span>
        <span className="switch-text">Guided mode</span>
      </label>
      <span className="spacer" />
      {voice.supported && (
        <button type="button" className="ctl icon" aria-label={muted ? 'Narration voice off' : 'Narration voice on'} title="Narration voice (M)" aria-pressed={!muted} onClick={() => playback.setMuted(!muted)}>
          {muted ? <VolumeX size={16} aria-hidden="true" /> : <Volume2 size={16} aria-hidden="true" />}
        </button>
      )}
      <button type="button" className="ctl icon" aria-label="Captions" title="Captions (C)" aria-pressed={captions} onClick={() => playback.setCaptions(!captions)}>
        <Captions size={16} aria-hidden="true" />
      </button>
      <label className="speed-pick" title="Narration and animation speed">
        <span className="sr-only">Narration and animation speed</span>
        <select value={speed} onChange={(e) => playback.setSpeed(Number(e.target.value))} aria-label="Speed">
          {SPEEDS.map((s) => <option key={s} value={s}>{s}×</option>)}
        </select>
      </label>
      <VoicePick />
      <button type="button" className="ctl icon" aria-label="Start the lesson again" title="Start again" onClick={playback.restart}>
        <RotateCcw size={16} aria-hidden="true" />
      </button>
      {fullscreen.available && (
        <button type="button" className="ctl icon" aria-label={fullscreen.on ? 'Leave full screen' : 'Full screen'} title="Full screen (F)" aria-pressed={fullscreen.on} onClick={fullscreen.toggle}>
          {fullscreen.on ? <Minimize size={16} aria-hidden="true" /> : <Maximize size={16} aria-hidden="true" />}
        </button>
      )}
      <button type="button" className="ctl primary" aria-label="Next" title="Next scene" onClick={() => lesson.next()} disabled={state.atEnd}>
        <span className="ctl-text">Next</span> <ChevronRight size={16} aria-hidden="true" />
      </button>
    </div>
  )
}

// ---- the explanation beside the stage -------------------------------------------------------------

export function ExplainPanel({
  scene, lesson, state, playback, children,
}: {
  scene: Scene
  lesson: LessonPlayer
  state: PlayerState
  playback: Playback
  children?: ReactNode
}) {
  const [tab, setTab] = useState<'explain' | 'scenes'>('explain')
  const steps = scene.timeline?.steps ?? []
  const step = steps[state.index]
  const kind = kindOf(step)
  const KindIcon = kind.icon
  const objectives = scene.metadata.objectives ?? []
  return (
    <section className="explain" aria-label="Lesson">
      <div className="tabs" role="tablist" aria-label="Lesson views">
        <button type="button" role="tab" aria-selected={tab === 'explain'} onClick={() => setTab('explain')}>Explain</button>
        <button type="button" role="tab" aria-selected={tab === 'scenes'} onClick={() => setTab('scenes')}>Steps · {state.total}</button>
      </div>
      {tab === 'explain' ? (
        <div className="explain-body">
          <p className="step-count">
            <span className="kind"><KindIcon size={12} aria-hidden="true" /> {kind.label}</span>
            Step {state.index + 1} of {state.total}
            {state.title ? ` · ${state.title}` : ''}
          </p>
          <p className="narration-text" aria-live="polite">
            {playback.voice.at >= 0 ? <Spoken text={state.narration} at={playback.voice.at} /> : state.narration}
          </p>
          {state.callout && (
            <aside className={`callout ${state.callout.tone}`}>
              <b>{state.callout.tone === 'idea' ? 'Key idea' : state.callout.tone === 'tip' ? 'Tip' : 'Watch out'}</b>
              <span>{state.callout.text}</span>
            </aside>
          )}
          {state.changes.length > 0 && (
            <div className="changes">
              <h2>What changed in this step</h2>
              <ul>{state.changes.map((c) => <li key={c}>{c}</li>)}</ul>
            </div>
          )}
          {objectives.length > 0 && state.index === 0 && (
            <div className="changes">
              <h2>In this lesson you will</h2>
              <ul>{objectives.map((o) => <li key={o}>{o}</li>)}</ul>
            </div>
          )}
          <div className="actions" role="group" aria-label="Lesson steps">
            <button type="button" className="secondary" onClick={() => lesson.replay()}>Replay step</button>
          </div>
          <p className="hint keys-hint"><kbd>Space</kbd> play or pause · <kbd>←</kbd> <kbd>→</kbd> scenes · <kbd>F</kbd> full screen · <kbd>M</kbd> voice · <kbd>C</kbd> captions</p>
        </div>
      ) : (
        <ol className="scene-list">
          {steps.map((s, i) => {
            const Icon = kindOf(s).icon
            return (
              <li key={s.id}>
                <button type="button" className={i === state.index ? 'current' : ''} aria-current={i === state.index ? 'step' : undefined} onClick={() => { lesson.goTo(i); setTab('explain') }}>
                  <Icon size={14} aria-hidden="true" /> <span>{s.title ?? `Step ${i + 1}`}</span>
                  <small>{kindOf(s).label}</small>
                </button>
              </li>
            )
          })}
        </ol>
      )}
      {children}
    </section>
  )
}
