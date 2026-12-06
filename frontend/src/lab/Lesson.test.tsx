import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach } from 'vitest'
import { Lab } from './Lab'

const RESOLVER = 'Resolver (your internet provider)'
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
  expect(screen.getByRole('button', { name: /Back/ })).toBeDisabled()
})

test('Next reveals the next piece, and Back takes it away again', () => {
  render(<Lab name="dns" />)
  fireEvent.click(screen.getByRole('button', { name: /Next/ }))
  expect(screen.getByText(stepText(2))).toBeInTheDocument()
  expect(screen.getByText(RESOLVER)).toBeInTheDocument()
  expect(screen.getByText('Servers asked')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Back/ }))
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

test('read-aloud says nothing until switched on, then reads each step as it appears', () => {
  const spoken: string[] = []
  vi.stubGlobal('SpeechSynthesisUtterance', class { text: string; constructor(text: string) { this.text = text } })
  const synth = { cancel: vi.fn(), speak: vi.fn((u: { text: string }) => spoken.push(u.text)) }
  vi.stubGlobal('speechSynthesis', synth)
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true })

  render(<Lab name="dns" />)
  expect(spoken).toEqual([]) // a page never starts talking by itself
  fireEvent.click(screen.getByLabelText(/Read each step aloud/))
  expect(spoken).toHaveLength(1)
  expect(spoken[0]).toMatch(/You type example.com/)
  act(() => fireEvent.click(screen.getByRole('button', { name: /Next/ })))
  expect(spoken).toHaveLength(2)
  expect(spoken[1]).toMatch(/asks a resolver/)
  fireEvent.click(screen.getByLabelText(/Read each step aloud/)) // off again
  expect(synth.cancel).toHaveBeenCalled()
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

test('read-aloud marks the word being spoken, releases the cued highlight at its phrase, and ends cleanly', () => {
  type U = { text: string; onstart?: () => void; onboundary?: (e: { charIndex: number }) => void; onend?: () => void }
  let last: U | undefined
  vi.stubGlobal('SpeechSynthesisUtterance', class { text: string; constructor(t: string) { this.text = t; last = this as unknown as U } })
  const synth = { cancel: vi.fn(), speak: vi.fn() }
  vi.stubGlobal('speechSynthesis', synth)
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true })

  const { container } = render(<Lab name="dns" />)
  fireEvent.click(screen.getByRole('button', { name: 'Go to step 3' }))
  expect(container.querySelectorAll('.halo')).toHaveLength(1) // not reading yet: the outline is there at once
  fireEvent.click(screen.getByLabelText(/Read each step aloud/)) // now the highlight waits for its words
  expect(container.querySelectorAll('.halo')).toHaveLength(0)
  const text = last!.text
  act(() => { last!.onstart?.(); last!.onboundary?.({ charIndex: 0 }) })
  expect(container.querySelector('mark.spoken')?.textContent).toBe('This')
  act(() => last!.onboundary?.({ charIndex: text.toLowerCase().indexOf('a root server') }))
  expect(container.querySelectorAll('.halo')).toHaveLength(1) // the voice reached "a root server"
  act(() => last!.onend?.())
  expect(container.querySelector('mark.spoken')).toBeNull()
})
