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

test('shows what the tutor knows, in words', async () => {
  mockApi()
  render(<Profile />)
  expect(await screen.findByText('binary search')).toBeInTheDocument()
  expect(screen.getByText(/new or shaky · seen 3×/)).toBeInTheDocument()
  expect(screen.getByText(/thinks the list need not be sorted/)).toBeInTheDocument()
  expect(screen.getByLabelText('What I want to learn')).toHaveValue('pass data structures')
})

test('saving goals and interests sends them and confirms that the next message will use them', async () => {
  const calls = mockApi()
  render(<Profile />)
  await screen.findByText('binary search')
  fireEvent.change(screen.getByLabelText('What I want to learn'), { target: { value: 'learn graphs' } })
  fireEvent.change(screen.getByLabelText(/Things I like/), { target: { value: 'chess, music' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByRole('status')).toHaveTextContent(/from the next message/)
  const put = calls.find((c) => c.startsWith('PUT /api/profile '))!
  expect(JSON.parse(put.slice(put.indexOf('{')))).toMatchObject({ goals: 'learn graphs', interests: ['chess', 'music'] })
})

test('a topic and a misconception can each be forgotten', async () => {
  const calls = mockApi()
  render(<Profile />)
  fireEvent.click(await screen.findByRole('button', { name: 'Forget binary search' }))
  await waitFor(() => expect(screen.getByText('No topics yet.')).toBeInTheDocument())
  fireEvent.click(screen.getByRole('button', { name: /Forget: thinks the list/ }))
  await waitFor(() => expect(screen.getByText('None noted.')).toBeInTheDocument())
  expect(calls).toEqual(expect.arrayContaining([expect.stringMatching(/DELETE .*topics\/binary%20search/), expect.stringMatching(/DELETE .*misconceptions\/m1/)]))
})

test('mastery bands use words, and the page has no automatic accessibility violations', async () => {
  expect([band(0.1), band(0.5), band(0.9)]).toEqual(['new or shaky', 'learning', 'confident'])
  mockApi()
  const { container } = render(<Profile />)
  await screen.findByText('binary search')
  const r = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])
})
