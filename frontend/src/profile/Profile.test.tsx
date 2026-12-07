import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import axe from 'axe-core'
import { Profile } from './Profile'
import { band } from './api'
import type { Profile as Data } from './api'

const data: Data = {
  level_notes: 'new to programming',
  goals: 'pass data structures',
  interests: ['chess'],
  topics: [{ name: 'binary search', mastery: 0.2, evidence: 3, last_seen: '2026-12-06T10:00:00+00:00' }],
  misconceptions: [{ id: 'm1', topic: 'binary search', text: 'thinks the list need not be sorted', seen: null }],
  name: 'Sam',
  style: 'brief',
  language: '',
  about: ['asks for a worked example first'],
}

function mockApi() {
  const calls: string[] = []
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? 'GET'} ${url} ${init?.body ?? ''}`)
    if (init?.method === 'DELETE' && url.includes('/misconceptions/')) return { ok: true, json: async () => ({ ...data, misconceptions: [] }) }
    if (init?.method === 'DELETE') return { ok: true, json: async () => ({ ...data, topics: [] }) }
    if (init?.method === 'PUT' && url.endsWith('/api/profile')) return { ok: true, json: async () => JSON.parse(String(init.body)) && { ...data, ...JSON.parse(String(init.body)) } }
    return { ok: true, json: async () => data }
  }))
  return calls
}

afterEach(() => vi.unstubAllGlobals())

test('a form about you and notes on how you learn; topics are not listed here', async () => {
  mockApi()
  render(<Profile />)
  expect(await screen.findByText('asks for a worked example first')).toBeInTheDocument()
  expect(screen.getByLabelText('What should the tutor call you?')).toHaveValue('Sam')
  expect(screen.getByRole('radio', { name: /Brief/ })).toBeChecked()
  expect(screen.queryByText('binary search')).toBeNull()
})

test('saving sends the form and confirms that the next message will use it', async () => {
  const calls = mockApi()
  render(<Profile />)
  await screen.findByText('asks for a worked example first')
  fireEvent.change(screen.getByLabelText('What I want to learn'), { target: { value: 'learn graphs' } })
  fireEvent.change(screen.getByLabelText(/Things I like/), { target: { value: 'chess, music' } })
  fireEvent.click(screen.getByRole('radio', { name: /Thorough/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByRole('status')).toHaveTextContent(/from your next message/)
  const put = calls.find((c) => c.startsWith('PUT /api/profile '))!
  expect(JSON.parse(put.slice(put.indexOf('{')))).toMatchObject({ goals: 'learn graphs', interests: ['chess', 'music'], style: 'thorough', name: 'Sam' })
})

test('a note can be forgotten', async () => {
  const calls = mockApi()
  render(<Profile />)
  fireEvent.click(await screen.findByRole('button', { name: /Forget: asks for a worked/ }))
  await waitFor(() => expect(screen.getByText(/Nothing yet/)).toBeInTheDocument())
  expect(calls.some((c) => c.startsWith('PUT /api/profile ') && c.includes('"about":[]'))).toBe(true)
})

test('mastery bands use words, and the page has no automatic accessibility violations', async () => {
  expect([band(0.1), band(0.5), band(0.9)]).toEqual(['new or shaky', 'learning', 'confident'])
  mockApi()
  const { container } = render(<Profile />)
  await screen.findByText('asks for a worked example first')
  const r = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])
})
