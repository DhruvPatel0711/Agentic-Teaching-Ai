import { act, fireEvent, render, screen } from '@testing-library/react'
import dns from '../fixtures/scenes/dns-lesson.json'
import { validateScene } from '../engine/validate/validate'
import { Lab } from './Lab'

const scene = () => structuredClone(dns) as Record<string, any> // eslint-disable-line
const group = (c: HTMLElement) => c.querySelector('svg.scene > g')!.getAttribute('transform')!
const reduceMotion = () => vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), addEventListener() {}, removeEventListener() {} }))
afterEach(() => vi.unstubAllGlobals())

test('dragging the stage turns the scene (the box faces change), and Reset view brings it back', () => {
  const { container } = render(<Lab name="queueing" />)
  const svg = container.querySelector('svg.scene')!
  const faces = () => [...container.querySelectorAll('.shape.machine .side-left, .shape.machine .side-right')].map((p) => p.getAttribute('points')).join('|')
  const before = faces()
  expect(screen.queryByRole('button', { name: 'Reset view' })).toBeNull()
  fireEvent.pointerDown(svg, { pointerId: 1, clientX: 100, clientY: 100 })
  fireEvent.pointerMove(svg, { pointerId: 1, clientX: 400, clientY: 100 }) // 300 px sideways: 120 degrees
  fireEvent.pointerUp(svg, { pointerId: 1 })
  expect(faces()).not.toBe(before)
  fireEvent.click(screen.getByRole('button', { name: 'Reset view' }))
  expect(faces()).toBe(before)
  expect(screen.queryByRole('button', { name: 'Reset view' })).toBeNull()
})

test('the wheel zooms, shift-drag moves, and a double click goes home', () => {
  const { container } = render(<Lab name="queueing" />)
  const svg = container.querySelector('svg.scene')!
  const home = group(container)
  fireEvent.wheel(svg, { deltaY: -300, clientX: 0, clientY: 0 })
  expect(group(container)).not.toBe(home)
  expect(group(container)).toMatch(/scale\(1\.5/)
  fireEvent.pointerDown(svg, { pointerId: 2, clientX: 50, clientY: 50, shiftKey: true })
  fireEvent.pointerMove(svg, { pointerId: 2, clientX: 90, clientY: 70, shiftKey: true })
  fireEvent.pointerUp(svg, { pointerId: 2 })
  fireEvent.doubleClick(svg)
  expect(group(container)).toBe(home)
})

test('the keyboard can turn and zoom the stage too: shift+arrows, plus and minus, 0 to reset', () => {
  const { container } = render(<Lab name="queueing" />)
  const svg = container.querySelector('svg.scene') as SVGElement
  const home = group(container)
  svg.focus()
  fireEvent.keyDown(svg, { key: '+' })
  expect(group(container)).not.toBe(home)
  fireEvent.keyDown(svg, { key: 'ArrowRight', shiftKey: true })
  expect(screen.getByRole('button', { name: 'Reset view' })).toBeInTheDocument()
  fireEvent.keyDown(svg, { key: '0' })
  expect(group(container)).toBe(home)
})

test('a drag that starts on an element turns the scene without selecting it', () => {
  const { container } = render(<Lab name="queueing" />)
  const svg = container.querySelector('svg.scene')!
  const el = screen.getByRole('button', { name: /^Server\. Select/ })
  fireEvent.pointerDown(el, { pointerId: 3, clientX: 10, clientY: 10 })
  fireEvent.pointerMove(svg, { pointerId: 3, clientX: 80, clientY: 10 })
  fireEvent.pointerUp(svg, { pointerId: 3 })
  fireEvent.click(el)
  expect(el).toHaveAttribute('aria-pressed', 'false')
  fireEvent.pointerDown(el, { pointerId: 4, clientX: 10, clientY: 10 })
  fireEvent.pointerUp(svg, { pointerId: 4 })
  fireEvent.click(el) // a plain click still selects
  expect(el).toHaveAttribute('aria-pressed', 'true')
})

test('a step brings its own view (zoom, turn) when motion is reduced, and notes appear for that step only', () => {
  reduceMotion()
  const { container } = render(<Lab name="dns" />)
  fireEvent.click(screen.getByRole('button', { name: 'Go to step 1' }))
  expect(group(container)).toMatch(/scale\(1\.15/) // the first scene zooms to the browser
  fireEvent.click(screen.getByRole('button', { name: 'Go to step 6' }))
  expect(container.querySelector('.note')).toHaveTextContent('The answer')
  fireEvent.click(screen.getByRole('button', { name: 'Go to step 5' }))
  expect(container.querySelector('.note')).toBeNull()
})

test('zones appear once all their members are visible; shapes carry their variant and tone', () => {
  const { container } = render(<Lab name="dns" />)
  fireEvent.click(screen.getByRole('button', { name: 'Go to step 3' }))
  expect(container.querySelector('.zone')).toBeNull() // only the root server is shown so far
  fireEvent.click(screen.getByRole('button', { name: 'Go to step 5' }))
  expect(container.querySelector('.zone')).toHaveTextContent('The DNS system')
  expect(container.querySelector('.shape.cylinder.tone-blue')).not.toBeNull()
  expect(container.querySelector('.shape.monitor')).not.toBeNull()
  expect(container.querySelector('.shape.machine.tone-purple')).not.toBeNull()
})

test('the stage shows the legend and the numbers a scene puts on the drawing', () => {
  render(<Lab name="dns" />)
  fireEvent.click(screen.getByRole('button', { name: 'Go to step 5' }))
  expect(screen.getByRole('list', { name: 'Legend' })).toHaveTextContent('your question')
  const hud = document.querySelector('.hud')!
  expect(hud).toHaveTextContent('Servers asked')
  expect(hud).toHaveTextContent('130')
})

test('the checker rejects a note on a missing element, a zone with a missing member and a camera that focuses nothing', () => {
  const s = scene()
  s.timeline.steps[5].actions.push({ type: 'note', target: 'ghost', title: 'x', lines: [] })
  s.zones[0].members.push('phantom')
  s.timeline.steps[0].camera = { focus: ['nobody'] }
  s.timeline.steps[1].actions.push({ type: 'note', target: 'resolver', cue: 'words that are not said' })
  const codes = validateScene(s).issues.map((i) => `${i.code} ${i.path}`)
  expect(codes).toEqual(expect.arrayContaining([
    expect.stringMatching(/^UNKNOWN_TARGET timeline\.steps\[5\]\.actions\[\d+\]\.target/),
    expect.stringMatching(/^UNKNOWN_TARGET zones\[0\]\.members\[3\]/),
    expect.stringMatching(/^UNKNOWN_TARGET timeline\.steps\[0\]\.camera\.focus\[0\]/),
    expect.stringMatching(/^UNKNOWN_TARGET timeline\.steps\[1\]\.actions\[\d+\]\.cue/),
  ]))
})

test('the richer DNS lesson is valid with no warnings', () => {
  expect(validateScene(dns).issues).toEqual([])
  act(() => {})
})

test('a connector tag shows on the steps about that connector, and every tag on the last step', () => {
  const { container } = render(<Lab name="dns" />)
  const tags = () => [...container.querySelectorAll('.connector-chip')].map((g) => g.textContent)
  fireEvent.click(screen.getByRole('button', { name: 'Go to step 2' }))
  expect(tags()).toEqual(['example.com?'])
  fireEvent.click(screen.getByRole('button', { name: 'Go to step 3' }))
  expect(tags()).toEqual([])
  fireEvent.click(screen.getByRole('button', { name: 'Go to step 6' }))
  expect(tags()).toEqual(['example.com?'])
})
