import { fireEvent, render, screen } from '@testing-library/react'
import axe from 'axe-core'
import graphBfs from '../fixtures/scenes/graph-bfs.json'
import graphDijkstra from '../fixtures/scenes/graph-dijkstra.json'
import treeInorder from '../fixtures/scenes/tree-inorder.json'
import { validateScene } from '../engine/validate/validate'
import { Lab } from './Lab'

const step = () => fireEvent.click(screen.getByRole('button', { name: /Step/ }))

test.each([['graph-bfs', graphBfs], ['graph-dijkstra', graphDijkstra], ['tree-inorder', treeInorder]])('%s is a valid scene with no warnings', (_n, fixture) => {
  expect(validateScene(fixture).issues).toEqual([])
})

test('bad graphs are explained: unknown node, missing weight, missing side, two left children', () => {
  const bad = (f: unknown, edit: (g: Record<string, any>) => void) => { // eslint-disable-line
    const c = structuredClone(f) as Record<string, any> // eslint-disable-line
    edit(c.overlays.graphs[0])
    return validateScene(c).issues.map((i) => `${i.code} ${i.path}`)
  }
  expect(bad(graphBfs, (g) => { g.edges[0].to = 'Z'; g.start = 'Q' })).toEqual(expect.arrayContaining([expect.stringMatching(/^UNKNOWN_TARGET .*edges\[0\]\.to/), expect.stringMatching(/^UNKNOWN_TARGET .*start/)]))
  expect(bad(graphDijkstra, (g) => { delete g.edges[0].weight })).toEqual(expect.arrayContaining([expect.stringMatching(/^BAD_RANGE .*weight/)]))
  expect(bad(treeInorder, (g) => { delete g.edges[0].side })).toEqual(expect.arrayContaining([expect.stringMatching(/^BAD_RANGE .*side/)]))
  expect(bad(treeInorder, (g) => { g.edges[1].side = 'left' })).toEqual(expect.arrayContaining([expect.stringMatching(/^DUPLICATE_ID .*edges\[1\]/)]))
})

test('breadth-first search marks the current node, the queue and the visit order, and steps back', () => {
  render(<Lab name="graph" />)
  expect(screen.getByText(/Start at A/)).toBeInTheDocument()
  step()
  expect(screen.getByText(/Take A from the front/)).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Visited in order' })).toHaveTextContent('A')
  step()
  expect(screen.getByText(/B is new: mark it/)).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Queue' })).toHaveTextContent('B')
  fireEvent.click(screen.getByRole('button', { name: /Back/ }))
  expect(screen.getByText(/Take A from the front/)).toBeInTheDocument()
})

test('Dijkstra shows distances and finishes with the cheapest cost to each place', () => {
  render(<Lab name="dijkstra" />)
  for (let i = 0; i < 60 && !screen.getByRole('button', { name: /Step/ }).hasAttribute('disabled'); i++) step()
  expect(screen.getByText(/shortest distances/)).toBeInTheDocument()
  expect(screen.getByRole('group', { name: /Visited so far: A, C, B/ })).toBeInTheDocument()
})

test('a tree walk outputs nodes in order and shows the call stack', () => {
  render(<Lab name="tree" />)
  for (let i = 0; i < 80 && !screen.getByRole('button', { name: /Step/ }).hasAttribute('disabled'); i++) step()
  expect(screen.getByText(/The output order is A, B, D, F, G, I/)).toBeInTheDocument()
})

test('prediction asks which node comes next, blocks Step, and scores', () => {
  render(<Lab name="dijkstra" />)
  fireEvent.click(screen.getByLabelText(/Predict which node comes next/))
  for (let i = 0; i < 40 && !screen.queryByRole('group', { name: 'Prediction' }); i++) step()
  expect(screen.getByRole('group', { name: 'Prediction' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Step/ })).toBeDisabled()
  const options = screen.getByRole('group', { name: 'Prediction' }).querySelectorAll('button')
  fireEvent.click(options[0])
  expect(screen.getByRole('status')).toHaveTextContent(/Correct|Not quite/)
  expect(screen.getByText(/Predictions right so far: [01] of 1/)).toBeInTheDocument()
})

test('graphs have no automatic accessibility violations', async () => {
  for (const name of ['graph', 'dijkstra', 'tree'] as const) {
    const { container, unmount } = render(<Lab name={name} />)
    const r = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })
    expect(r.violations.map((v) => `${name} ${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')} ${v.nodes[0]?.html.slice(0, 120)}`)).toEqual([])
    unmount()
  }
})
