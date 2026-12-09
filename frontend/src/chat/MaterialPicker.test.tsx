import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { Composer } from './Composer'
import { mentionAt } from './MaterialPicker'
import type { DocumentInfo } from './socket'

test('mentionAt finds the @word being typed at the end only', () => {
  expect(mentionAt('explain @sli')).toBe('sli')
  expect(mentionAt('@')).toBe('')
  expect(mentionAt('mail me@x.com')).toBeNull()
  expect(mentionAt('@notes and more')).toBeNull()
})

test('typing @ lists your files; picking one makes a chip and clears the @word', async () => {
  const doc = { id: 'd1', kind: 'pdf', title: 'Graph slides', source: '', status: 'ready', error: null, n_chunks: 3 }
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => [doc, { ...doc, id: 'd2', title: 'Old notes' }] })))
  let picked: DocumentInfo[] = []
  function Box() {
    const [v, setV] = useState('')
    const [f, setF] = useState<DocumentInfo[]>([])
    picked = f
    return <Composer value={v} onChange={setV} onSend={() => {}} busy={false} pictures={[]} onFiles={() => {}} onRemovePicture={() => {}} focus={f} onFocus={setF} />
  }
  render(<Box />)
  fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'explain @gra' } })
  const option = await screen.findByRole('option', { name: /Graph slides/ })
  expect(screen.queryByRole('option', { name: /Old notes/ })).toBeNull()
  expect(option).toHaveAttribute('aria-selected', 'true') // Enter would pick it
  fireEvent.click(option)
  expect(picked.map((d) => d.id)).toEqual(['d1'])
  expect(screen.getByLabelText('Message')).toHaveValue('explain ')
  expect(screen.getByRole('button', { name: 'Do not use Graph slides' })).toBeInTheDocument()
  vi.unstubAllGlobals()
})
