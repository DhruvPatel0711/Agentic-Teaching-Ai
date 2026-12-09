import { fireEvent, render, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { ErrorNote, friendly } from './ErrorNote'

test('provider errors read as one plain sentence; the raw text stays folded', () => {
  expect(friendly("all models failed: groq: RateLimitError: Error code: 429 - tokens per day (TPD). Please try again in 19m31s")).toMatch(/about 19 minutes/)
  expect(friendly('Error code: 413 - Request too large')).toMatch(/too large/)
  expect(friendly('the connection dropped')).toMatch(/connection/)
  expect(friendly('Error: profile: 502')).toMatch(/server is not answering/)
  expect(friendly('route 1502 ok')).not.toMatch(/server/)
  const retry = vi.fn()
  render(<ErrorNote message="RuntimeError: boom" onRetry={retry} />)
  expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong while answering. Try again.')
  expect(screen.getByText('RuntimeError: boom').closest('details')).not.toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  expect(retry).toHaveBeenCalled()
})
