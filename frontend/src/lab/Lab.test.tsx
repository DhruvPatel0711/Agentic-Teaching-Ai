import { fireEvent, render, screen, within } from '@testing-library/react'
import queueing from '../fixtures/scenes/queueing-poc.json'
import { Lab } from './Lab'

const TITLE = queueing.metadata.title

function editScene(change: (scene: Record<string, any>) => void) { // eslint-disable-line
  const scene = structuredClone(queueing) as Record<string, any> // eslint-disable-line
  change(scene)
  fireEvent.change(screen.getByLabelText('Scene JSON'), { target: { value: JSON.stringify(scene) } })
  fireEvent.click(screen.getByRole('button', { name: 'Check and apply' }))
}

test('shows the scene, its controls and its numbers', () => {
  render(<Lab />)
  expect(screen.getByRole('heading', { name: TITLE })).toBeInTheDocument()
  for (const name of ['Start', 'Pause', 'Step', 'Reset']) {
    expect(screen.getByRole('button', { name })).toBeInTheDocument()
  }
  expect(screen.getByLabelText(/Arrival rate/)).toBeInTheDocument()
  expect(screen.getByRole('group', { name: new RegExp(TITLE) })).toBeInTheDocument() // the SVG scene, named with a live description
  expect(screen.getByText('Waiting now')).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('Server: Healthy')
})

test('stepping once runs the simulation and records history', () => {
  render(<Lab />)
  expect(screen.getByText(/Paused · 0.0 s/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Step' }))
  expect(screen.getByText(/Paused · 0.1 s/)).toBeInTheDocument()
  expect(screen.getByLabelText(/^Replay/)).toBeInTheDocument() // the scrubber appears once there is a past
})

test('the replay scrubber goes back in time', () => {
  render(<Lab />)
  for (let i = 0; i < 10; i++) fireEvent.click(screen.getByRole('button', { name: 'Step' }))
  expect(screen.getByText(/Paused · 1.0 s/)).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText(/^Replay/), { target: { value: '4' } })
  expect(screen.getByText(/Paused · 0.4 s/)).toBeInTheDocument()
})

test('capacity is locked while running, with the reason, and free again when paused', () => {
  render(<Lab />)
  const capacity = screen.getByLabelText(/Line capacity/)
  expect(capacity).toBeEnabled()
  fireEvent.click(screen.getByRole('button', { name: 'Start' }))
  expect(capacity).toBeDisabled()
  expect(screen.getByText('Pause to change this.')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
  expect(capacity).toBeEnabled()
})

test('choosing a scenario sets the input values', () => {
  render(<Lab />)
  fireEvent.change(screen.getByLabelText('Scenario'), { target: { value: 'overload' } })
  expect(screen.getByText('3.0 customers/s')).toBeInTheDocument()
  expect(screen.getByText('Arrivals exceed what the server can handle.')).toBeInTheDocument()
})

test('a broken scene is rejected with reasons, and the old scene stays on screen', () => {
  render(<Lab />)
  editScene((s) => {
    s.metadata.title = 'A different title'
    s.relations[0].target = 'nowhere'
    s.overlays.metricCards[0].variableRef = 'ghost'
  })
  const issues = within(screen.getByLabelText('Checker results'))
  expect(issues.getByText(/No element with id "nowhere"/)).toBeInTheDocument()
  expect(issues.getByText(/No variable named "ghost"/)).toBeInTheDocument()
  expect(screen.getByText(/Rejected/)).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: TITLE })).toBeInTheDocument() // unchanged
})

test('a valid edit replaces the scene', () => {
  render(<Lab />)
  editScene((s) => {
    s.metadata.title = 'My own queue'
  })
  expect(screen.getByRole('heading', { name: 'My own queue' })).toBeInTheDocument()
  expect(screen.getByText('Applied.')).toBeInTheDocument()
})

test('text that is not JSON is explained, not crashed on', () => {
  render(<Lab />)
  fireEvent.change(screen.getByLabelText('Scene JSON'), { target: { value: '{ not json' } })
  fireEvent.click(screen.getByRole('button', { name: 'Check and apply' }))
  expect(screen.getByText(/Not valid JSON/)).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: TITLE })).toBeInTheDocument()
})
