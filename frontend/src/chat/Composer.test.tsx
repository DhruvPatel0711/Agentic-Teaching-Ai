import { fireEvent, render, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { Composer } from './Composer'

const pic = { mime: 'image/jpeg', data: 'AAAA', url: 'data:image/jpeg;base64,AAAA' }

test('attached pictures show as thumbnails, can be removed, and let an empty message be sent', () => {
  const remove = vi.fn()
  render(<Composer value="" onChange={() => {}} onSend={() => {}} busy={false} pictures={[pic]} onFiles={() => {}} onRemovePicture={remove} />)
  expect(screen.getByRole('img', { name: 'Attached picture 1' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled()
  fireEvent.click(screen.getByRole('button', { name: 'Remove picture 1' }))
  expect(remove).toHaveBeenCalledWith(0)
})

test('any pasted file is handed on, and files being read show their state and why one failed', () => {
  const add = vi.fn()
  const { rerender } = render(<Composer value="" onChange={() => {}} onSend={() => {}} busy={false} pictures={[]} onFiles={add} onRemovePicture={() => {}} />)
  const file = new File(['x'], 'notes.pdf', { type: 'application/pdf' })
  fireEvent.paste(screen.getByLabelText('Message'), { clipboardData: { files: [file] } })
  expect(add).toHaveBeenCalledWith([file])
  const dismiss = vi.fn()
  rerender(<Composer value="" onChange={() => {}} onSend={() => {}} busy={false} pictures={[]} onFiles={add} onRemovePicture={() => {}} onDismissImport={dismiss}
    imports={[{ key: 'a', name: 'talk.mp3', size: 3_400_000, state: 'reading' }, { key: 'b', name: 'quiet.wav', state: 'failed', detail: 'No speech found in this file.' }, { key: 'c', name: 'notes.pdf', size: 52_000, progress: 40, state: 'uploading' }]} />)
  expect(screen.getAllByRole('status')[0]).toHaveTextContent('Reading… · 3.2 MB')
  expect(screen.getAllByRole('status')[1]).toHaveTextContent('Uploading 40% · 51 KB')
  expect(screen.queryByRole('button', { name: 'Dismiss notes.pdf' })).toBeNull() // only once it is done
  expect(screen.getByRole('alert')).toHaveTextContent('Could not read it. No speech found in this file.')
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss quiet.wav' }))
  expect(dismiss).toHaveBeenCalledWith('b')
  expect(screen.getByRole('button', { name: 'Attach files' })).toBeEnabled()
})
