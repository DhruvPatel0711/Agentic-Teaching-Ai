import { fireEvent, render, screen } from '@testing-library/react'
import axe from 'axe-core'
import { Lab } from './Lab'
import { parseValues } from '../engine/algorithms/sort'

const text = (re: RegExp) => screen.getByText(re)

test('starts at step 1 showing the list, the pseudocode and zero work done', () => {
  render(<Lab name="sorting" />)
  expect(text(/Step 1 of/)).toBeInTheDocument()
  expect(screen.getByRole('group', { name: /List now: 5, 3, 8, 1, 9, 2, 7/ })).toBeInTheDocument()
  expect(screen.getByLabelText('Comparisons: 0')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Back/ })).toBeDisabled()
})

test('stepping forward compares and swaps; stepping back restores exactly what was shown', () => {
  render(<Lab name="sorting" />)
  const group = () => screen.getByRole('group', { name: /List now/ }).getAttribute('aria-label')
  const start = group()
  fireEvent.click(screen.getByRole('button', { name: /Step/ })) // compare 5 and 3
  expect(text(/Is 5 bigger than 3\?/)).toBeInTheDocument()
  expect(screen.getByLabelText('Comparisons: 1')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Step/ })) // swap
  expect(group()).toContain('3, 5, 8, 1, 9, 2, 7')
  expect(screen.getByLabelText('Moves: 1')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Back/ }))
  fireEvent.click(screen.getByRole('button', { name: /Back/ }))
  expect(group()).toBe(start)
  expect(screen.getByLabelText('Comparisons: 0')).toBeInTheDocument()
})

test('the line being run is marked in the pseudocode, not only coloured', () => {
  render(<Lab name="sorting" />)
  fireEvent.click(screen.getByRole('button', { name: /Step/ }))
  const now = screen.getAllByRole('listitem').filter((li) => li.getAttribute('aria-current') === 'step')
  expect(now).toHaveLength(1)
  expect(now[0]).toHaveTextContent('if a[i] > a[i + 1]')
})

test('the algorithm can be changed and the list replaced; a bad list is refused with a reason', () => {
  render(<Lab name="sorting" />)
  fireEvent.change(screen.getByLabelText('Algorithm'), { target: { value: 'merge' } })
  expect(screen.getAllByText(/Merge sort/).length).toBeGreaterThan(0)
  fireEvent.change(screen.getByLabelText('List to sort'), { target: { value: '4, x, 2' } })
  fireEvent.click(screen.getByRole('button', { name: 'Use this list' }))
  expect(screen.getByText(/whole numbers from 1 to 99/i)).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('List to sort'), { target: { value: '9, 2, 6' } })
  fireEvent.click(screen.getByRole('button', { name: 'Use this list' }))
  expect(screen.getByRole('group', { name: /List now: 9, 2, 6/ })).toBeInTheDocument()
})

test('prediction asks before a comparison, blocks Step until answered, and scores the answer', () => {
  render(<Lab name="sorting" />)
  fireEvent.click(screen.getByLabelText(/Predict before each comparison/))
  fireEvent.click(screen.getByRole('button', { name: /Step/ })) // now on a comparison of 5 and 3
  expect(screen.getByRole('group', { name: 'Prediction' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Step/ })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: /Yes, something moves/ })) // 5 > 3: right
  expect(screen.getByRole('status')).toHaveTextContent('Correct')
  expect(screen.getByText(/Predictions right so far: 1 of 1/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Step/ })).toBeEnabled()
})

test('values are parsed with clear limits', () => {
  expect(parseValues('5, 3  8')).toEqual({ values: [5, 3, 8] })
  expect(parseValues('5')).toHaveProperty('error')
  expect(parseValues('0, 4')).toHaveProperty('error')
  expect(parseValues(Array(17).fill(3).join(','))).toHaveProperty('error')
})

test('the visualiser has no automatic accessibility violations', async () => {
  const { container } = render(<Lab name="sorting" />)
  const r = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])
})

test('quick sort marks the pivot and shows the call stack, the recursion tree and the work chart', () => {
  render(<Lab name="sorting" />)
  fireEvent.change(screen.getByLabelText('Algorithm'), { target: { value: 'quick' } })
  fireEvent.click(screen.getByRole('button', { name: /Step/ }))
  expect(screen.getByText(/as the pivot/)).toBeInTheDocument()
  expect(screen.getByText('◆ pivot')).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Call stack' })).toHaveTextContent('quickSort(0, 6)')
  expect(screen.getByRole('region', { name: 'Recursion tree so far' })).toBeInTheDocument()
  expect(screen.getByRole('img', { name: /Work for lists of 4 to 32 items/ })).toBeInTheDocument()
})

test('heap sort can be chosen and finishes sorted', () => {
  render(<Lab name="sorting" />)
  fireEvent.change(screen.getByLabelText('Algorithm'), { target: { value: 'heap' } })
  for (let i = 0; i < 200 && !screen.getByRole('button', { name: /Step/ }).hasAttribute('disabled'); i++) fireEvent.click(screen.getByRole('button', { name: /Step/ }))
  expect(screen.getByRole('group', { name: /List now: 1, 2, 3, 5, 7, 8, 9/ })).toBeInTheDocument()
})
