import { fireEvent, render, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { Composer } from './Composer'

const pic = { mime: 'image/jpeg', data: 'AAAA', url: 'data:image/jpeg;base64,AAAA' }

test('attached pictures show as thumbnails, can be removed, and let an empty message be sent', () => {
  const remove = vi.fn()
  render(<Composer value="" onChange={() => {}} onSend={() => {}} busy={false} pictures={[pic]} onPictures={() => {}} onRemovePicture={remove} />)
  expect(screen.getByRole('img', { name: 'Attached picture 1' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled()
  fireEvent.click(screen.getByRole('button', { name: 'Remove picture 1' }))
  expect(remove).toHaveBeenCalledWith(0)
})

test('the picture button stops at three, and a pasted image is taken instead of text', () => {
  const add = vi.fn()
  const { rerender } = render(<Composer value="" onChange={() => {}} onSend={() => {}} busy={false} pictures={[]} onPictures={add} onRemovePicture={() => {}} />)
  const file = new File(['x'], 'p.png', { type: 'image/png' })
  fireEvent.paste(screen.getByLabelText('Message'), { clipboardData: { files: [file] } })
  expect(add).toHaveBeenCalledWith([file])
  rerender(<Composer value="" onChange={() => {}} onSend={() => {}} busy={false} pictures={[pic, pic, pic]} onPictures={add} onRemovePicture={() => {}} />)
  expect(screen.getByRole('button', { name: 'Attach a picture' })).toBeDisabled()
})
