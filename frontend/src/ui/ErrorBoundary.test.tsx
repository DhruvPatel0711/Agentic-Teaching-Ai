import { fireEvent, render, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { ErrorBoundary } from './ErrorBoundary'

test('a part that throws while drawing shows a plain error and Retry; the rest of the page stays', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {}) // React logs the caught error
  let broken = true
  function Card() {
    if (broken) throw new Error('cannot read properties of undefined')
    return <p>Card works</p>
  }
  render(<><p>Rest of the page</p><ErrorBoundary what="This card"><Card /></ErrorBoundary></>)
  expect(screen.getByRole('alert')).toHaveTextContent('This card could not be shown.')
  expect(screen.getByText('Rest of the page')).toBeInTheDocument()
  broken = false
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  expect(screen.getByText('Card works')).toBeInTheDocument()
})
