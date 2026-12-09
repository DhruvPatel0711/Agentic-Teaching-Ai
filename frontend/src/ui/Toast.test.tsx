import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { deleteWithUndo, Toaster } from './Toast'

afterEach(() => vi.useRealTimers())

test('deleting hides at once; Undo brings it back and the server is never told', () => {
  vi.useFakeTimers()
  const hide = vi.fn(), restore = vi.fn(), commit = vi.fn(() => Promise.resolve())
  render(<Toaster />)
  act(() => deleteWithUndo('"Week 1" deleted', hide, restore, commit))
  expect(hide).toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
  act(() => { vi.advanceTimersByTime(7000) })
  expect(restore).toHaveBeenCalled()
  expect(commit).not.toHaveBeenCalled()
})

test('without Undo the server is told once the toast is gone', () => {
  vi.useFakeTimers()
  const commit = vi.fn(() => Promise.resolve())
  render(<Toaster />)
  act(() => deleteWithUndo('deleted', () => {}, () => {}, commit))
  expect(commit).not.toHaveBeenCalled()
  act(() => { vi.advanceTimersByTime(6100) })
  expect(commit).toHaveBeenCalledTimes(1)
})
