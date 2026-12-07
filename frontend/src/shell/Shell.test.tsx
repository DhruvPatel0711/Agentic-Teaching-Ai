import { fireEvent, render, screen } from '@testing-library/react'
import axe from 'axe-core'
import { Composer } from '../chat/Composer'
import { MessageActions } from '../chat/MessageActions'
import { Starters } from '../chat/Starters'
import { Gallery } from '../lab/Gallery'
import { Sidebar } from './Sidebar'

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => [] })))
  localStorage.clear()
  document.documentElement.removeAttribute('data-theme')
})
afterEach(() => vi.unstubAllGlobals())

const convos = [{ id: 'a', title: 'Binary search', updated_at: '' }, { id: 'b', title: 'DNS', updated_at: '' }]

test('the sidebar lists conversations, marks the open one and opens another', () => {
  const open = vi.fn()
  render(<Sidebar conversations={convos} activeId="a" connected onOpen={open} />)
  expect(screen.getByRole('button', { name: 'Binary search' })).toHaveAttribute('aria-current', 'page')
  fireEvent.click(screen.getByRole('button', { name: 'DNS' }))
  expect(open).toHaveBeenCalledWith('b')
  fireEvent.click(screen.getByRole('button', { name: /New conversation/ }))
  expect(open).toHaveBeenLastCalledWith(null)
  expect(screen.getByRole('status')).toHaveTextContent('Connected')
})

test('on a phone the menu opens as a drawer and Escape closes it', () => {
  render(<Sidebar conversations={convos} activeId={null} connected={false} onOpen={() => {}} />)
  const button = screen.getByRole('button', { name: 'Open the menu' })
  expect(button).toHaveAttribute('aria-expanded', 'false')
  fireEvent.click(button)
  expect(button).toHaveAttribute('aria-expanded', 'true')
  expect(screen.getByRole('complementary', { name: 'Menu' })).toHaveClass('open')
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(screen.getByRole('complementary', { name: 'Menu' })).not.toHaveClass('open')
  expect(screen.getByRole('status')).toHaveTextContent('Reconnecting')
})

test('the colour choice is applied to the page and remembered', () => {
  render(<Sidebar conversations={[]} activeId={null} connected onOpen={() => {}} />)
  fireEvent.click(screen.getByRole('button', { name: 'Dark' }))
  expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
  expect(localStorage.getItem('tutor-theme')).toBe('dark')
  expect(screen.getByRole('button', { name: 'Dark' })).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(screen.getByRole('button', { name: 'Match my computer' }))
  expect(document.documentElement.hasAttribute('data-theme')).toBe(false)
})

test('a starter card sends its question', () => {
  const pick = vi.fn()
  render(<Starters onPick={pick} />)
  fireEvent.click(screen.getByRole('button', { name: /Merge sort/ }))
  expect(pick).toHaveBeenCalledWith('Show me how merge sort works step by step.')
})

test('the message box sends on Enter, not on Shift+Enter, and "/" jumps to it', () => {
  const send = vi.fn()
  render(<Composer value="hello" onChange={() => {}} onSend={send} busy={false} pictures={[]} onPictures={() => {}} onRemovePicture={() => {}} />)
  const box = screen.getByLabelText('Message')
  fireEvent.keyDown(box, { key: 'Enter', shiftKey: true })
  expect(send).not.toHaveBeenCalled()
  fireEvent.keyDown(box, { key: 'Enter' })
  expect(send).toHaveBeenCalledTimes(1)
  ;(document.activeElement as HTMLElement | null)?.blur()
  fireEvent.keyDown(document.body, { key: '/' })
  expect(box).toHaveFocus()
})

test('the send button waits while the tutor answers or the box is empty', () => {
  const { rerender } = render(<Composer value="" onChange={() => {}} onSend={() => {}} busy={false} pictures={[]} onPictures={() => {}} onRemovePicture={() => {}} />)
  expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled()
  rerender(<Composer value="hi" onChange={() => {}} onSend={() => {}} busy pictures={[]} onPictures={() => {}} onRemovePicture={() => {}} />)
  expect(screen.getByRole('button', { name: 'Waiting for the answer' })).toBeDisabled()
})

test('answer actions: copy shows a confirmation, and a visual can be asked for once', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  const show = vi.fn()
  render(<MessageActions text="Latency is delay." canShow onShow={show} onAsk={() => {}} busy={false} />)
  fireEvent.click(screen.getByRole('button', { name: 'Copy the answer' }))
  expect(writeText).toHaveBeenCalledWith('Latency is delay.')
  expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Show as a visual/ }))
  expect(show).toHaveBeenCalled()
})

test('the gallery lists every scene with what to try, and the shell has no accessibility violations', async () => {
  const { container } = render(<><Sidebar conversations={convos} activeId="a" connected onOpen={() => {}} /><Gallery /></>)
  expect(screen.getByRole('link', { name: /Quadratic explorer/ })).toHaveAttribute('href', '#/lab/quadratic')
  expect(screen.getByRole('link', { name: /Why sorting gets expensive/ })).toBeInTheDocument()
  const r = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])
})
