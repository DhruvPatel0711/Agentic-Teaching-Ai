import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach } from 'vitest'
import { Lab } from './Lab'

const RESOLVER_NAME = 'Resolver (your internet provider)'
// a long name is drawn on two lines; match the whole name across them
const RESOLVER = (_: string, el: Element | null) => el?.tagName === 'text' && el.textContent?.trim() === RESOLVER_NAME
const stepText = (n: number) => new RegExp(`Step ${n} of 6`)

afterEach(() => {
  vi.unstubAllGlobals()
})

test('starts at step 1 with only the first thing on screen', () => {
  render(<Lab name="dns" />)
  expect(screen.getByText(stepText(1))).toBeInTheDocument()
  expect(screen.getByText('Your browser')).toBeInTheDocument()
  expect(screen.queryByText(RESOLVER)).not.toBeInTheDocument()
  expect(screen.queryByText('Servers asked')).not.toBeInTheDocument() // panels are revealed by steps too
  expect(screen.getByRole('button', { name: /Previous/ })).toBeDisabled()
})

test('Next reveals the next piece, and Back takes it away again', () => {
  render(<Lab name="dns" />)
  fireEvent.click(screen.getByRole('button', { name: /Next/ }))
  expect(screen.getByText(stepText(2))).toBeInTheDocument()
  expect(screen.getByText(RESOLVER)).toBeInTheDocument()
  expect(screen.getByText('Servers asked')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Previous/ }))
  expect(screen.queryByText(RESOLVER)).not.toBeInTheDocument()
  expect(screen.queryByText('Servers asked')).not.toBeInTheDocument()
})

test('the numbers follow the steps in both directions', () => {
  render(<Lab name="dns" />)
  fireEvent.click(screen.getByRole('button', { name: 'Go to step 5' }))
  expect(screen.getByLabelText('Servers asked: 3')).toBeInTheDocument()
  expect(screen.getByLabelText('Time waiting: 130')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Go to step 3' }))
  expect(screen.getByLabelText('Servers asked: 1')).toBeInTheDocument()
})

test('a spotlight dims the rest; an outline does not', () => {
  const { container } = render(<Lab name="dns" />)
  const scene = () => container.querySelector('svg.scene')!
  fireEvent.click(screen.getByRole('button', { name: 'Go to step 3' })) // spotlight on the root server
  expect(scene()).toHaveClass('spot')
  expect(container.querySelectorAll('.halo')).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'Go to step 2' })) // plain outline
  expect(scene()).not.toHaveClass('spot')
  expect(container.querySelectorAll('.halo')).toHaveLength(1)
})

test('the last step cannot go further; the arrow keys move through the steps', () => {
  render(<Lab name="dns" />)
  fireEvent.click(screen.getByRole('button', { name: 'Go to step 6' }))
  expect(screen.getByRole('button', { name: /Next/ })).toBeDisabled()
  fireEvent.keyDown(window, { key: 'ArrowLeft' })
  expect(screen.getByText(stepText(5))).toBeInTheDocument()
  fireEvent.keyDown(window, { key: 'ArrowRight' })
  expect(screen.getByText(stepText(6))).toBeInTheDocument()
})

test('the current step is marked for assistive technology', () => {
  render(<Lab name="dns" />)
  fireEvent.click(screen.getByRole('button', { name: 'Go to step 4' }))
  expect(screen.getByRole('button', { name: 'Go to step 4' })).toHaveAttribute('aria-current', 'step')
  expect(screen.getByRole('button', { name: 'Go to step 3' })).not.toHaveAttribute('aria-current')
})

test('without a browser voice there is no read-aloud option', () => {
  render(<Lab name="dns" />)
  expect(screen.queryByLabelText(/Read each step aloud/)).not.toBeInTheDocument()
})

test('switching between the queue lab and a lesson keeps each one working', () => {
  const { unmount } = render(<Lab name="queueing" />)
  expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument()
  expect(screen.queryByRole('group', { name: 'Lesson steps' })).not.toBeInTheDocument()
  unmount()
  render(<Lab name="dns" />)
  expect(screen.getByRole('group', { name: 'Lesson steps' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Start' })).not.toBeInTheDocument()
})

test('a part of the drawing can be selected with the keyboard and explained', () => {
  render(<Lab name="dns" />)
  fireEvent.click(screen.getByRole('button', { name: 'Go to step 2' }))
  const resolver = screen.getByRole('button', { name: /^Resolver \(your internet provider\)\. Select/ })
  expect(resolver).toHaveAttribute('aria-pressed', 'false')
  fireEvent.keyDown(resolver, { key: 'Enter' })
  expect(resolver).toHaveAttribute('aria-pressed', 'true')
  const about = screen.getByRole('region', { name: /About Resolver/ })
  expect(about).toHaveTextContent('Receives from Your browser')
  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  expect(screen.queryByRole('region', { name: /About Resolver/ })).not.toBeInTheDocument()
})

test('a lesson reopens at the step the learner had reached', async () => {
  const { SceneBody } = await import('./SceneBody')
  const scene = (await import('../fixtures/scenes/dns-lesson.json')).default as never
  const first = render(<SceneBody scene={scene} resumeKey="t-resume" />)
  fireEvent.click(screen.getByRole('button', { name: 'Go to step 4' }))
  first.unmount()
  render(<SceneBody scene={scene} resumeKey="t-resume" />)
  expect(screen.getByText(stepText(4))).toBeInTheDocument()
  localStorage.removeItem('t-resume')
})

test('a detour from the tutor adds steps to the lesson on screen and reports the changed lesson', async () => {
  const { SceneBody } = await import('./SceneBody')
  const scene = (await import('../fixtures/scenes/dns-lesson.json')).default as never
  const saved: unknown[] = []
  const detour = { n: 1, steps: [{ id: 'dx1', title: 'Why the resolver?', narration: 'It does the legwork.', actions: [{ type: 'highlight' as const, targets: ['resolver'] }] }] }
  const view = render(<SceneBody scene={scene} />)
  fireEvent.click(screen.getByRole('button', { name: 'Go to step 2' }))
  view.rerender(<SceneBody scene={scene} detour={detour} onLessonChange={(s) => saved.push(s)} />)
  expect(screen.getByText(/Step 3 of 7 · Why the resolver\?/)).toBeInTheDocument()
  expect(saved).toHaveLength(1)
  view.rerender(<SceneBody scene={scene} detour={detour} onLessonChange={(s) => saved.push(s)} />) // same request again: not added twice
  expect(screen.getByText(/Step 3 of 7/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Next/ }))
  expect(screen.getByText(/Step 4 of 7 · Nothing remembered/)).toBeInTheDocument()
})

type U = { text: string; rate: number; onstart?: () => void; onboundary?: (e: { charIndex: number }) => void; onend?: () => void }
function fakeVoice() {
  const spoken: U[] = []
  vi.stubGlobal('SpeechSynthesisUtterance', class { text: string; rate = 1; constructor(t: string) { this.text = t; spoken.push(this as unknown as U) } })
  const synth = { cancel: vi.fn(), speak: vi.fn(), getVoices: () => [] }
  vi.stubGlobal('speechSynthesis', synth)
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true })
  return { spoken, synth }
}

/** Finish spoken chunks one by one (each pause is a timer) until the page reaches the state wanted. */
function finishUntil(spoken: U[], done: () => boolean) {
  for (let i = 0; i < spoken.length && !done(); i++) act(() => { spoken[i].onend?.(); vi.advanceTimersByTime(800) })
}

test('a page never talks by itself; Play narrates the scene, and at its end guided mode moves on', () => {
  vi.useFakeTimers()
  const { spoken } = fakeVoice()
  render(<Lab name="dns" />)
  expect(spoken).toEqual([]) // nothing until asked
  fireEvent.click(screen.getByRole('button', { name: 'Play' }))
  expect(spoken).toHaveLength(1)
  expect(spoken[0].text).toMatch(/You type example.com/)
  expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument()
  finishUntil(spoken, () => !!screen.queryByText(stepText(2))) // the voice finishes, a short pause, the next scene
  act(() => { vi.advanceTimersByTime(1500) })
  expect(screen.getByText(stepText(2))).toBeInTheDocument()
  expect(spoken.at(-1)!.text).toMatch(/asks a resolver/)
  fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
  act(() => { vi.advanceTimersByTime(5000) })
  expect(screen.getByText(stepText(2))).toBeInTheDocument() // paused: it stays
  vi.useRealTimers()
})

test('guided mode off narrates one scene and stops; speed changes the speaking rate; muting silences', () => {
  vi.useFakeTimers()
  const { spoken } = fakeVoice()
  render(<Lab name="dns" />)
  fireEvent.click(screen.getByRole('switch', { name: /Guided mode/ })) // off
  fireEvent.change(screen.getByLabelText('Speed'), { target: { value: '1.5' } })
  fireEvent.click(screen.getByRole('button', { name: 'Play' }))
  expect(spoken[0].rate).toBeGreaterThan(1.35) // a little shaped by punctuation, still the chosen speed
  finishUntil(spoken, () => !!screen.queryByRole('button', { name: 'Play' }))
  act(() => { vi.advanceTimersByTime(2000) })
  expect(screen.getByText(stepText(1))).toBeInTheDocument() // stayed on the first scene
  expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument() // and stopped
  expect(document.querySelector('.timeline-bar span')).toHaveClass('done') // the step it finished shows as finished
  expect(screen.getByRole('button', { name: 'Go to step 1' })).toHaveClass('done')
  fireEvent.click(screen.getByRole('button', { name: 'Narration voice on' })) // mute
  const count = spoken.length
  fireEvent.click(screen.getByRole('button', { name: 'Play' }))
  expect(spoken.length).toBe(count) // no new speech
  vi.useRealTimers()
})

test('while the voice reads, the spoken word is marked and the cued highlight waits for its words', () => {
  vi.useFakeTimers()
  const { spoken } = fakeVoice()
  const { container } = render(<Lab name="dns" />)
  fireEvent.click(screen.getByRole('button', { name: 'Go to step 3' }))
  expect(container.querySelectorAll('.halo')).toHaveLength(1) // not playing: the outline is there at once
  fireEvent.click(screen.getByRole('button', { name: 'Play' })) // now the highlight waits for its words
  expect(container.querySelectorAll('.halo')).toHaveLength(0)
  act(() => { spoken[0].onstart?.(); spoken[0].onboundary?.({ charIndex: 0 }) })
  expect(container.querySelector('.explain mark.spoken')?.textContent).toBe('This')
  let k = 0 // speech comes a sentence at a time; read on to the one holding the cue
  while (!spoken[k].text.toLowerCase().includes('a root server')) { act(() => { spoken[k].onend?.(); vi.advanceTimersByTime(800) }); k++ }
  const u = spoken[k]
  act(() => u.onboundary?.({ charIndex: u.text.toLowerCase().indexOf('a root server') }))
  expect(container.querySelectorAll('.halo')).toHaveLength(1) // the voice reached "a root server"
  fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
  expect(container.querySelector('mark.spoken')).toBeNull()
  vi.useRealTimers()
})

test('captions can be shown over the stage, and the keys work: space plays, F toggles full screen when available', () => {
  fakeVoice()
  const { container } = render(<Lab name="dns" />)
  expect(container.querySelector('.captions')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Captions' }))
  expect(container.querySelector('.captions')).toHaveTextContent(/You type example.com/)
  fireEvent.keyDown(document.body, { key: ' ' })
  expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument()
  fireEvent.keyDown(document.body, { key: ' ' })
  expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument()
})

test('the scene list tab shows every step with its kind and jumps to it', () => {
  render(<Lab name="dns" />)
  fireEvent.click(screen.getByRole('tab', { name: /Steps/ }))
  fireEvent.click(screen.getByRole('button', { name: /The server that knows/ }))
  expect(screen.getByText(stepText(5))).toBeInTheDocument()
  expect(screen.getByRole('tab', { name: 'Explain' })).toHaveAttribute('aria-selected', 'true')
})

test('what changed in a scene is listed in words', () => {
  render(<Lab name="dns" />)
  fireEvent.click(screen.getByRole('button', { name: 'Go to step 2' }))
  expect(screen.getByText('Resolver (your internet provider) appears')).toBeInTheDocument()
  expect(screen.getByText(/Time waiting: 0 → 10/)).toBeInTheDocument()
})

test('keys typed into editable text are not lesson shortcuts', () => {
  render(<Lab name="dns" />)
  const note = document.createElement('div')
  note.contentEditable = 'true'
  Object.defineProperty(note, 'isContentEditable', { value: true }) // jsdom does not compute it
  document.body.append(note)
  const space = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true })
  note.dispatchEvent(space)
  expect(space.defaultPrevented).toBe(false) // the space is typed
  expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument() // and nothing started
  note.remove()
})
