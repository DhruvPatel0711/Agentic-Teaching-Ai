import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { Cards } from './Cards'
import type { Card } from './socket'

afterEach(() => vi.unstubAllGlobals())

const base = { onAsk: vi.fn(), conversationId: 'c1', busy: false }

function setup(card: Card) {
  const onChange = vi.fn()
  const view = render(<Cards cards={[card]} onChange={onChange} {...base} />)
  return { onChange, view }
}

test('a multiple-choice quiz checks the pick at once, shows why, and tells the profile', () => {
  const fetchMock = vi.fn().mockResolvedValue({ ok: true })
  vi.stubGlobal('fetch', fetchMock)
  const { onChange } = setup({ id: 'q', kind: 'quiz', mode: 'choice', topic: 'TCP', question: 'Why?', options: ['a', 'b', 'c', 'd'], correct_index: 2, explanation: 'Because c.', key_points: ['k'] })
  fireEvent.click(screen.getByRole('button', { name: /^B/ }))
  expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ picked: 1 }))
  expect(fetchMock).toHaveBeenCalledWith('/api/cards/record', expect.objectContaining({ body: expect.stringContaining('"incorrect"') }))
})

test('a finished choice quiz marks the right and the wrong option and offers follow-ups', () => {
  setup({ id: 'q', kind: 'quiz', mode: 'choice', topic: 'TCP', question: 'Why?', options: ['a', 'b', 'c', 'd'], correct_index: 2, explanation: 'Because c.', key_points: ['k'], picked: 1 })
  expect(screen.getByLabelText('correct answer')).toBeInTheDocument()
  expect(screen.getByLabelText('your answer, not correct')).toBeInTheDocument()
  expect(screen.getByText('Because c.')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Another question' }))
  expect(base.onAsk).toHaveBeenCalledWith(expect.stringContaining('TCP'))
})

test('clarifying choices send the picked option as the learner message', () => {
  const onAsk = vi.fn()
  const onChange = vi.fn()
  render(<Cards cards={[{ id: 'c', kind: 'choices', question: 'Which level?', options: ['Beginner', 'Advanced'] }]} onChange={onChange} onAsk={onAsk} conversationId={null} busy={false} />)
  fireEvent.click(screen.getByRole('button', { name: 'Advanced' }))
  expect(onAsk).toHaveBeenCalledWith('Advanced')
  expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ picked: 1 }))
})

test('practice: hints open one at a time, the answer is checked by the server, the solution can be shown', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ correct: true }) }))
  const { onChange } = setup({ id: 'p', kind: 'practice', topic: 'Algebra', problems: [{ question: 'Solve x+1=3', hints: ['Subtract 1'], answer: 'x = 2', explanation: 'x = 3 - 1.' }] })
  fireEvent.click(screen.getByRole('button', { name: 'Hint' }))
  expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ problems: [expect.objectContaining({ hintsShown: 1 })] }))
  fireEvent.change(screen.getByLabelText('Answer to problem 1'), { target: { value: '2' } })
  fireEvent.click(screen.getByRole('button', { name: 'Check' }))
  await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ problems: [expect.objectContaining({ correct: true, given: '2' })] })))
})

test('worked maths renders the exact result, its steps, and a graph', () => {
  const { view } = setup({ id: 'm', kind: 'math', operation: 'solve', variable: 'x', input: 'x^2-4=0', result_latex: 'x = -2, \quad x = 2', result_text: 'x = -2, x = 2', steps: [{ text: 'Find the discriminant', latex: 'D = 16' }], plot: 'x^2 - 4' })
  expect(view.container.querySelector('.katex')).not.toBeNull()
  expect(screen.getByText('Find the discriminant')).toBeInTheDocument()
  expect(screen.getByRole('img', { name: /Graph of x\^2 - 4/ })).toBeInTheDocument()
})

test('a document card previews the text and downloads the chosen file type', async () => {
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, headers: new Headers({ 'content-disposition': 'attachment; filename="Guide.pdf"' }), blob: async () => new Blob(['x']) })
  vi.stubGlobal('fetch', fetchMock)
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }))
  setup({ id: 'd', kind: 'document', format: 'docx', title: 'Guide', markdown: '## Part\n\nHello' })
  expect(screen.getByRole('heading', { name: 'Part' })).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('File type'), { target: { value: 'pdf' } })
  fireEvent.click(screen.getByRole('button', { name: /Download/ }))
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/exports', expect.objectContaining({ body: expect.stringContaining('"format":"pdf"') })))
})

test('a quiz set, one question at a time: verdict at once, Explain this opens in the card, Next moves on', async () => {
  const fetchMock = vi.fn().mockImplementation((url: string) =>
    Promise.resolve(url === '/api/cards/grade-set'
      ? { ok: true, json: () => Promise.resolve({ grades: [{ verdict: 'correct', feedback: 'Yes.' }] }) }
      : { ok: true }))
  vi.stubGlobal('fetch', fetchMock)
  const choice = { mode: 'choice' as const, question: 'Pick', options: ['a', 'b', 'c', 'd'], correct_index: 0, explanation: 'Because A.', key_points: ['k'] }
  let card: Card = { id: 's', kind: 'quiz', topic: 'TCP', questions: [choice, choice, { mode: 'short', question: 'Why?', key_points: ['k'] }] }
  const onChange = vi.fn((c: Card) => { card = c })
  const ask = vi.fn()
  const { rerender } = render(<Cards cards={[card]} onChange={onChange} {...base} onAsk={ask} />)
  const again = () => rerender(<Cards cards={[card]} onChange={onChange} {...base} onAsk={ask} />)
  expect(screen.getByText('0 of 3 answered', { exact: false })).toBeTruthy()
  expect(screen.getAllByRole('button', { name: /^A/ })).toHaveLength(1) // one question on screen
  fireEvent.click(screen.getByRole('button', { name: /^Aa/ }))
  again()
  expect(screen.getByRole('status')).toHaveTextContent('Correct')
  expect(screen.queryByText('Because A.')).toBeNull() // only when asked
  fireEvent.click(screen.getByRole('button', { name: 'Explain this' }))
  expect(screen.getByText('Because A.')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Tell me more' }))
  expect(ask).toHaveBeenCalledWith(expect.stringContaining('Question: Pick'))
  fireEvent.click(screen.getByRole('button', { name: /Next question/ }))
  fireEvent.click(screen.getByRole('button', { name: /^Bb/ }))
  again()
  expect(screen.getByRole('status')).toHaveTextContent('Not quite')
  fireEvent.click(screen.getByRole('button', { name: /Next question/ }))
  fireEvent.change(screen.getByLabelText('Your answer to question 3'), { target: { value: 'To agree on numbers' } })
  again()
  fireEvent.click(screen.getByRole('button', { name: 'Check' }))
  await waitFor(() => expect(card).toMatchObject({ submitted: true }))
  again()
  expect(screen.getByText('2 of 3 right', { exact: false })).toBeTruthy() // the header; the score below counts up
  expect([...document.querySelectorAll('.quiz-progress li')].map((li) => li.className.trim())).toEqual(['right', 'wrong', 'right current'])
  expect(fetchMock).toHaveBeenCalledWith('/api/cards/grade-set', expect.objectContaining({ body: expect.stringContaining('To agree on numbers') }))
  fireEvent.click(screen.getByRole('button', { name: 'Show all questions' }))
  expect(screen.getAllByRole('button', { name: /^Aa/ }).length).toBe(2) // both choice questions listed
})
