import dns from '../../fixtures/scenes/dns-lesson.json'
import type { Scene } from '../schema/types.generated'
import { validateScene } from '../validate/validate'
import { LessonPlayer, lessonStateAt, visibleIds } from './lesson'

const scene = (): Scene => {
  const r = validateScene(structuredClone(dns))
  if (!r.ok) throw new Error(JSON.stringify(r.issues))
  return r.scene
}

test('the DNS lesson is a valid scene with no warnings', () => {
  const r = validateScene(dns)
  expect(r.issues).toEqual([])
  expect(r.ok).toBe(true)
})

test('what is visible grows as steps reveal things, and is worked out from the steps alone', () => {
  const s = scene()
  expect([...lessonStateAt(s, 0).visible]).toEqual(['browser'])
  expect([...lessonStateAt(s, 1).visible].sort()).toEqual(['browser', 'mAsked', 'mWait', 'resolver'])
  expect(lessonStateAt(s, 4).visible.has('auth')).toBe(true)
  // asking for step 1 after step 4 gives the same as asking for it first: nothing is remembered
  expect([...lessonStateAt(s, 1).visible].sort()).toEqual(['browser', 'mAsked', 'mWait', 'resolver'])
})

test('highlights and packets belong to one step only; set values hold on', () => {
  const s = scene()
  const four = lessonStateAt(s, 3)
  expect([...four.highlight!.ids]).toEqual(['tld'])
  expect(four.highlight!.effect).toBe('spotlight')
  expect(four.flows).toEqual([{ connector: 'askTld', count: 1 }])
  expect(four.values).toEqual({ waitMs: 80, asked: 2 })
  expect(lessonStateAt(s, 5).flows).toEqual([{ connector: 'askResolver', count: 1 }])
  expect(lessonStateAt(s, 0).flows).toEqual([]) // nothing carried over
})

test('connectors and labels appear with the things they belong to', () => {
  const s = scene()
  const early = visibleIds(s, lessonStateAt(s, 0))!
  expect(early.has('askResolver')).toBe(false) // the resolver is not shown yet
  const later = visibleIds(s, lessonStateAt(s, 1))!
  expect(later.has('askResolver')).toBe(true)
  expect(later.has('askRoot')).toBe(false) // the root server is still hidden
  expect(visibleIds(s, null)).toBeNull() // no lesson: show everything
})

test('a step beyond the ends is clamped', () => {
  const s = scene()
  expect(lessonStateAt(s, -3).index).toBe(0)
  expect(lessonStateAt(s, 99).index).toBe(5)
})

test('the player walks forward and back, and stays inside the lesson', () => {
  const p = new LessonPlayer(scene())
  expect(p.getState()).toMatchObject({ index: 0, atStart: true, atEnd: false, total: 6 })
  p.back()
  expect(p.getState().index).toBe(0)
  for (let i = 0; i < 10; i++) p.next()
  expect(p.getState()).toMatchObject({ index: 5, atEnd: true })
  p.back()
  expect(p.getState().index).toBe(4)
})

test('variables follow the steps, in both directions', () => {
  const p = new LessonPlayer(scene())
  expect(p.store.get('asked')).toBe(0)
  p.goTo(4)
  expect(p.store.get('asked')).toBe(3)
  expect(p.store.get('waitMs')).toBe(130)
  p.goTo(2)
  expect(p.store.get('asked')).toBe(1)
  p.goTo(0) // before any step set them: back to the starting values
  expect(p.store.get('asked')).toBe(0)
  expect(p.store.get('waitMs')).toBe(0)
})

test('entering a step sends its packets, also when going back or replaying', () => {
  const p = new LessonPlayer(scene())
  const sent: string[] = []
  p.onFlow((flows) => sent.push(...flows.map((f) => f.connector)))
  p.next() // step 2
  p.next() // step 3
  expect(sent).toEqual(['askResolver', 'askRoot'])
  p.back() // returns to step 2
  expect(sent.at(-1)).toBe('askResolver')
  p.replay()
  expect(sent.at(-1)).toBe('askResolver')
  expect(sent).toHaveLength(4)
  p.goTo(0) // step 1 has no packets
  expect(sent).toHaveLength(4)
})

test('listeners hear about every change of step', () => {
  const p = new LessonPlayer(scene())
  const seen: number[] = []
  p.subscribe(() => seen.push(p.getState().index))
  p.next()
  p.next()
  p.back()
  p.next() // same step as before going back, but a real move
  expect(seen).toEqual([1, 2, 1, 2])
  p.goTo(2) // already there: nothing to announce
  expect(seen).toHaveLength(4)
})

test('a scene without steps cannot be played', () => {
  const s = scene()
  delete s.timeline
  expect(() => new LessonPlayer(s)).toThrow(/no lesson steps/)
})

test('the checker catches bad steps', () => {
  const bad = structuredClone(dns) as Record<string, any> // eslint-disable-line
  bad.timeline.steps[1].actions.push({ type: 'show', targets: ['askRoot'] }) // a connector
  bad.timeline.steps[2].actions.push({ type: 'highlight', targets: ['ghost'] })
  bad.timeline.steps[2].actions.push({ type: 'flow', connector: 'browser' }) // not a connector
  bad.timeline.steps[3].actions.push({ type: 'set', variable: 'asked', value: 99 }) // above max 6
  bad.timeline.steps[4].id = 's1' // duplicate step id
  const r = validateScene(bad)
  const found = r.issues.map((i) => `${i.code} ${i.path}`)
  expect(found).toEqual(
    expect.arrayContaining([
      expect.stringMatching(/^UNKNOWN_TARGET timeline.steps\[1\].actions\[\d+\].targets\[0\]/),
      expect.stringMatching(/^UNKNOWN_TARGET timeline.steps\[2\].*targets\[0\]/),
      expect.stringMatching(/^UNKNOWN_TARGET timeline.steps\[2\].*connector/),
      expect.stringMatching(/^BAD_RANGE timeline.steps\[3\]/),
      expect.stringMatching(/^DUPLICATE_ID timeline.steps\[4\].id/),
    ]),
  )
  const connectorHint = r.issues.find((i) => i.path.startsWith('timeline.steps[1]'))!
  expect(connectorHint.message).toMatch(/appear by themselves/)
})

test('an element no step ever shows is a warning', () => {
  const s = structuredClone(dns) as Record<string, any> // eslint-disable-line
  s.timeline.steps[4].actions = s.timeline.steps[4].actions.filter((a: any) => !(a.type === 'show')) // eslint-disable-line
  const r = validateScene(s)
  expect(r.ok).toBe(true)
  expect(r.issues.map((i) => i.code)).toEqual(['NEVER_SHOWN'])
  expect(r.issues[0].targetId).toBe('auth')
})

test('the Tutor can point at things already shown; moving on clears it', () => {
  const p = new LessonPlayer(scene())
  p.goTo(1)
  p.point(['resolver', 'root']) // root is not shown yet
  expect([...p.getState().highlight!.ids]).toEqual(['resolver'])
  p.next()
  expect([...p.getState().highlight!.ids]).toEqual(['root']) // the step's own highlight is back
  p.point(['nothing'])
  expect(p.getState().highlight).not.toBeNull()
})

test.each(['load-balancer-lesson', 'latency-lesson'])('the %s fixture is valid, with no warnings, and plays to the end', async (name) => {
  const fixture = (await import(`../../fixtures/scenes/${name}.json`)).default
  const r = validateScene(fixture)
  expect(r.issues).toEqual([])
  const p = new LessonPlayer(r.ok ? r.scene : (null as never))
  for (let i = 0; i < 20; i++) p.next()
  expect(p.getState().atEnd).toBe(true)
})

test('a detour adds steps right after the current one, lands on the first, and Next carries on', () => {
  const p = new LessonPlayer(scene())
  p.goTo(2)
  p.insert([
    { id: 'd1', title: 'Why the root?', narration: 'It knows who runs .com.', actions: [{ type: 'highlight', targets: ['root'] }] },
    { id: 'd2', title: 'And then?', narration: 'It points to the .com server.', actions: [] },
  ])
  expect(p.getState()).toMatchObject({ index: 3, total: 8, title: 'Why the root?' })
  expect([...p.getState().highlight!.ids]).toEqual(['root'])
  p.next()
  expect(p.getState().title).toBe('And then?')
  p.next()
  expect(p.getState().title).toBe('The root points the way') // the original step 4 is still there, in order
  expect(p.scene.timeline!.steps.map((s) => s.id).slice(0, 6)).toEqual(['s1', 's2', 's3', 'd1', 'd2', 's4'])
})

test('a detour never repeats a step id, and an empty one does nothing', () => {
  const p = new LessonPlayer(scene())
  p.insert([])
  expect(p.getState().total).toBe(6)
  p.insert([{ id: 's2', title: 'dup', narration: 'dup', actions: [] }])
  expect(p.getState().total).toBe(6)
})

test('what a detour adds still passes the checker', () => {
  const p = new LessonPlayer(scene())
  p.insert([{ id: 'dd1', title: 'More', narration: 'Detail.', actions: [{ type: 'highlight', targets: ['root'] }] }])
  expect(validateScene(p.scene).issues).toEqual([])
})

test('narration cues: while the voice reads, highlights and packets wait for their words', () => {
  const p = new LessonPlayer(scene())
  const sent: string[] = []
  p.onFlow((f) => sent.push(...f.map((x) => x.connector)))
  p.setCues(true)
  p.goTo(2) // step 3 has a cued flow and a cued highlight
  expect(p.getState().highlight).toBeNull()
  expect(p.getState().flows).toEqual([])
  expect(sent).toEqual([])
  p.reachCue('Starting at the top') // case does not matter
  expect(sent).toEqual(['askRoot'])
  expect(p.getState().highlight).toBeNull() // the highlight still waits for its own phrase
  p.reachCue('a root server')
  expect([...p.getState().highlight!.ids]).toEqual(['root'])
  p.reachCue('a root server') // repeating a cue changes nothing
  expect(sent).toEqual(['askRoot'])
})

test('without a voice everything happens as the step starts, and finishing the voice releases what is left', () => {
  const quiet = new LessonPlayer(scene())
  quiet.goTo(2)
  expect([...quiet.getState().highlight!.ids]).toEqual(['root'])
  const spoken = new LessonPlayer(scene())
  const sent: string[] = []
  spoken.onFlow((f) => sent.push(...f.map((x) => x.connector)))
  spoken.setCues(true)
  spoken.goTo(2)
  spoken.finishCues() // the voice ended or failed
  expect(sent).toEqual(['askRoot'])
  expect([...spoken.getState().highlight!.ids]).toEqual(['root'])
  spoken.goTo(3)
  expect(spoken.cuePhrases()).toEqual([]) // a step with no cues
  spoken.goTo(2)
  expect(spoken.getState().highlight).toBeNull() // coming back waits for the voice again
})

test('a cue must be words of the narration', () => {
  const bad = structuredClone(dns) as Record<string, any> // eslint-disable-line
  bad.timeline.steps[2].actions.find((a: any) => a.type === 'flow').cue = 'something never said' // eslint-disable-line
  const r = validateScene(bad)
  expect(r.issues.map((i) => `${i.code} ${i.path}`)).toEqual([expect.stringMatching(/^UNKNOWN_TARGET timeline\.steps\[2\]\.actions\[\d+\]\.cue/)])
})
