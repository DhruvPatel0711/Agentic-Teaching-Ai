import { fireEvent, render, screen } from '@testing-library/react'
import axe from 'axe-core'
import { Composer } from '../chat/Composer'
import { MessageActions } from '../chat/MessageActions'
import { Starters } from '../chat/Starters'
import { Gallery } from '../lab/Gallery'
import { groupChats, useChats } from './chats'
import { Nav } from './Nav'

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => [] })))
  localStorage.clear()
  document.documentElement.removeAttribute('data-theme')
})
afterEach(() => vi.unstubAllGlobals())

const convos = [{ id: '11111111-1111-4111-8111-111111111111', title: 'Binary search', updated_at: '' }, { id: '22222222-2222-4222-8222-222222222222', title: 'DNS', updated_at: '' }]

test('the navbar lists chats, marks the open one, and folds to an icon rail that is remembered', () => {
  useChats.setState({ list: convos, refresh: () => {} })
  location.hash = `#/c/${convos[0].id}`
  render(<Nav />)
  expect(screen.getByRole('link', { name: 'Binary search' })).toHaveAttribute('aria-current', 'page')
  expect(screen.getByRole('link', { name: 'DNS' })).toHaveAttribute('href', `#/c/${convos[1].id}`)
  expect(screen.getByRole('link', { name: /New chat/ })).toHaveAttribute('href', '#/')
  fireEvent.click(screen.getByRole('button', { name: 'Collapse the menu' }))
  expect(screen.queryByRole('link', { name: 'DNS' })).toBeNull() // the rail shows places only
  expect(screen.getByRole('link', { name: 'Boards' })).toBeTruthy() // named by its title
  expect(localStorage.getItem('nav-collapsed')).toBe('1')
  expect(document.documentElement.dataset.nav).toBe('rail')
})

test('chats are grouped by day, searchable, and the one being answered says so', () => {
  const now = new Date(2026, 11, 8, 15)
  const at = (d: number) => new Date(2026, 11, d, 10).toISOString()
  const list = [
    { id: '11111111-1111-4111-8111-111111111111', title: 'Binary search', updated_at: at(8) },
    { id: '22222222-2222-4222-8222-222222222222', title: 'DNS lookup', updated_at: at(7) },
    { id: '33333333-3333-4333-8333-333333333333', title: 'DNS caching', updated_at: at(3) },
    { id: '44444444-4444-4444-8444-444444444444', title: 'Old notes', updated_at: new Date(2026, 10, 20).toISOString() },
  ]
  expect(groupChats(list, '', now).map((g) => [g.label, g.chats.length])).toEqual([['Today', 1], ['Yesterday', 1], ['Previous 7 days', 1], ['Earlier', 1]])
  expect(groupChats(list, 'dns', now).flatMap((g) => g.chats.map((c) => c.title))).toEqual(['DNS lookup', 'DNS caching'])
  useChats.setState({ list, answering: list[1].id, refresh: () => {} })
  render(<Nav />)
  expect(screen.getByRole('link', { name: /DNS lookup/ })).toContainElement(screen.getByRole('status', { name: 'Answering' }))
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search chats' }), { target: { value: 'zzz' } })
  expect(screen.getByText(/No chat matches/)).toBeInTheDocument()
})

test('on a phone the menu opens as a drawer and Escape closes it', () => {
  useChats.setState({ list: convos, refresh: () => {} })
  render(<Nav />)
  const button = screen.getByRole('button', { name: 'Open the menu' })
  expect(button).toHaveAttribute('aria-expanded', 'false')
  fireEvent.click(button)
  expect(button).toHaveAttribute('aria-expanded', 'true')
  expect(screen.getByRole('navigation', { name: 'Main' })).toHaveClass('open')
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(screen.getByRole('navigation', { name: 'Main' })).not.toHaveClass('open')
})

test('the colour choice is applied to the page and remembered', () => {
  render(<Nav />)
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
  render(<Composer value="hello" onChange={() => {}} onSend={send} busy={false} pictures={[]} onFiles={() => {}} onRemovePicture={() => {}} />)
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
  const { rerender } = render(<Composer value="" onChange={() => {}} onSend={() => {}} busy={false} pictures={[]} onFiles={() => {}} onRemovePicture={() => {}} />)
  expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled()
  rerender(<Composer value="hi" onChange={() => {}} onSend={() => {}} busy pictures={[]} onFiles={() => {}} onRemovePicture={() => {}} />)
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
  const { container } = render(<><Nav /><Gallery /></>)
  expect(screen.getByRole('link', { name: /Quadratic explorer/ })).toHaveAttribute('href', '#/lab/quadratic')
  expect(screen.getByRole('link', { name: /Why sorting gets expensive/ })).toBeInTheDocument()
  const r = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])
})
