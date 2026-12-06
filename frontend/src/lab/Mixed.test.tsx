import { fireEvent, render, screen } from '@testing-library/react'
import axe from 'axe-core'
import mixed from '../fixtures/scenes/sorting-cost-lesson.json'
import { validateScene } from '../engine/validate/validate'
import { Lab } from './Lab'

// The point of this scene: blocks that were never designed together (narrated steps, a real sort
// trace, live numbers, a plot with a draggable point, a measured chart) compose in one scene.

test('the mixed scene is valid with no warnings', () => {
  expect(validateScene(mixed).issues).toEqual([])
})

test('lesson steps reveal the panels one by one while the sort keeps its own controls', () => {
  render(<Lab name="mixed" />)
  expect(screen.getByRole('group', { name: /List now: 5, 3, 8, 1, 9, 2, 7/ })).toBeInTheDocument() // step 1 shows the array
  expect(screen.queryByRole('group', { name: /Work against list size/ })).not.toBeInTheDocument() // plot not shown yet
  expect(screen.queryByRole('img', { name: /Work for lists of 4 to 32/ })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Go to step 3' }))
  expect(screen.getByRole('group', { name: /Work against list size/ })).toBeInTheDocument()
  expect(screen.getByRole('slider', { name: 'Your list, x value' })).toHaveAttribute('aria-valuenow', '22') // set by the lesson step
  fireEvent.click(screen.getByRole('button', { name: 'Go to step 4' }))
  expect(screen.getByRole('img', { name: /Work for lists of 4 to 32/ })).toBeInTheDocument()
})

test('the sort steps and the lesson steps do not disturb each other, and both feed the same cards', () => {
  render(<Lab name="mixed" />)
  fireEvent.click(screen.getByRole('button', { name: 'Step →' })) // trace step (not lesson step)
  fireEvent.click(screen.getByRole('button', { name: 'Step →' }))
  expect(screen.getByText(/Step 3 of \d+/, { selector: '.clock' })).toBeInTheDocument()
  expect(screen.getByText(/Step 1 of 4/)).toBeInTheDocument() // the lesson is still on its first step
  expect(screen.getByLabelText('Comparisons: 1')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Go to step 2' }))
  expect(screen.getByLabelText('Work, n squared: 144')).toBeInTheDocument() // a lesson step set n = 16; the derived card followed
  expect(screen.getByLabelText('Comparisons: 1')).toBeInTheDocument() // the trace kept its place
})

test('the mixed scene has no automatic accessibility violations', async () => {
  const { container } = render(<Lab name="mixed" />)
  fireEvent.click(screen.getByRole('button', { name: 'Go to step 4' }))
  const r = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])
})
