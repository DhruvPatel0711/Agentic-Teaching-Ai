import { render } from '@testing-library/react'
import axe from 'axe-core'
import { Lab } from './Lab'

// jsdom cannot compute colour contrast; that is covered by the measured ratios in DESIGN.md.
async function violations(container: HTMLElement) {
  const r = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })
  return r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)
}

test('the queue lab has no automatic accessibility violations', async () => {
  const { container } = render(<Lab name="queueing" />)
  expect(await violations(container)).toEqual([])
})

test('a lesson has no automatic accessibility violations', async () => {
  const { container } = render(<Lab name="dns" />)
  expect(await violations(container)).toEqual([])
})
