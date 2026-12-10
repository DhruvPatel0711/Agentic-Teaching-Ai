import { fireEvent, render, screen } from '@testing-library/react'
import axe from 'axe-core'
import { Lab } from './Lab'

const slider = (name: string) => screen.getByLabelText(new RegExp(`^${name}`)) as HTMLInputElement

const latex = (c: HTMLElement) => c.querySelector('annotation')?.textContent

test('starts as y = x² − 2x − 3 with its roots and vertex', () => {
  const { container } = render(<Lab name="quadratic" />)
  expect(latex(container)).toBe('y = x^2 - 2x - 3')
  expect(screen.getByLabelText('Root 1: -1.00')).toBeInTheDocument()
  expect(screen.getByLabelText('Root 2: 3.00')).toBeInTheDocument()
  expect(screen.getByLabelText('Vertex y: -4.00')).toBeInTheDocument()
})

test('moving a slider updates the equation, the table, the roots and the plot together', () => {
  const { container } = render(<Lab name="quadratic" />)
  fireEvent.change(slider('c'), { target: { value: '5' } }) // x² − 2x + 5: no real roots
  expect(latex(container)).toBe('y = x^2 - 2x + 5')
  expect(screen.getByLabelText('Root 1: —')).toBeInTheDocument() // unavailable, never 0
  expect(screen.queryByRole('slider', { name: /Root/ })).not.toBeInTheDocument()
  const row = screen.getAllByRole('row').find((r) => r.textContent?.startsWith('0'))!
  expect(row).toHaveTextContent('5') // y at x = 0 is c
  expect(screen.getByRole('group', { name: /Vertex at x = 1, y = 4/ })).toBeInTheDocument()
})

test('the point on the curve moves with the keyboard and reports its coordinates', () => {
  render(<Lab name="quadratic" />)
  const point = screen.getByRole('slider', { name: 'Point, x value' })
  expect(point).toHaveAttribute('aria-valuetext', 'x 2, y -3')
  fireEvent.keyDown(point, { key: 'ArrowRight' })
  expect(screen.getByRole('slider', { name: 'Point, x value' })).toHaveAttribute('aria-valuetext', 'x 2.1, y -2.79')
  expect(slider('Point x').value).toBe('2.1') // the slider and the point are one variable
})

test('a flat line (a = 0) has no vertex and no roots, and says so', () => {
  render(<Lab name="quadratic" />)
  fireEvent.change(slider('a'), { target: { value: '0' } })
  expect(screen.getByLabelText('Vertex x: —')).toBeInTheDocument()
})

test('the explorer has no automatic accessibility violations', async () => {
  const { container } = render(<Lab name="quadratic" />)
  const r = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])
})

test('typing a number is not fought key by key: 10000 passes through 1, 10, 100 and lands as typed', () => {
  render(<Lab name="sip" />)
  const monthly = screen.getByLabelText(/Monthly investment/)
  for (const typed of ['', '1', '10', '100', '1000', '10000']) fireEvent.change(monthly, { target: { value: typed } })
  fireEvent.blur(monthly)
  expect(monthly).toHaveValue(10000)
  expect(screen.getByText('₹12,00,000')).toBeInTheDocument() // 10,000 a month for 10 years
  fireEvent.change(monthly, { target: { value: '5' } }) // below the minimum: kept while typing...
  expect(monthly).toHaveValue(5)
  fireEvent.blur(monthly) // ...and clamped when you leave the field
  expect(monthly).toHaveValue(500)
})

test("a calculator's table leaves out rows beyond the chart's range: no counts past n tries", () => {
  render(<Lab name="binomial" />)
  const table = screen.getByRole('table', { name: /Chance of each count/ })
  const counts = [...table.querySelectorAll('tbody tr td:first-child')].map((td) => td.textContent)
  expect(counts).toEqual(['0', '1', '2', '3', '4', '5']) // 5 tries: nothing past 5, no "undefined"
})
