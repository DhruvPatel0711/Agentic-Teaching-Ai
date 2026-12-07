import { beforeEach, expect, test } from 'vitest'
import { addBlocks, freeSpot, patchData, removeBlocks, useBoard } from './store'
import { emptyDoc, type Block } from './types'

const block = (id: string, x = 0, y = 0): Block => ({ id, type: 'note', x, y, w: 200, h: 100, data: { text: id } })

beforeEach(() => useBoard.getState().load({ id: 'b', title: 'T', conversation_id: 'c', version: 1, doc: emptyDoc() }))

test('each commit is an undo step, and redo brings it back', () => {
  const s = useBoard.getState()
  s.commit(addBlocks(s.doc, [block('a')]))
  useBoard.getState().commit(addBlocks(useBoard.getState().doc, [block('b')]))
  useBoard.getState().undo()
  expect(useBoard.getState().doc.blocks.map((b) => b.id)).toEqual(['a'])
  useBoard.getState().redo()
  expect(useBoard.getState().doc.blocks.map((b) => b.id)).toEqual(['a', 'b'])
  expect(useBoard.getState().dirty).toBe(true)
})

test('typing in one note is one undo step, and a new change clears redo', () => {
  const s = useBoard.getState()
  s.commit(addBlocks(s.doc, [block('a')]))
  for (const t of ['h', 'he', 'hel']) useBoard.getState().commit(patchData(useBoard.getState().doc, 'a', { text: t }), 'note:a')
  useBoard.getState().undo()
  expect(useBoard.getState().doc.blocks[0].data.text).toBe('a') // back to before the typing, in one step
  useBoard.getState().commit(patchData(useBoard.getState().doc, 'a', { text: 'x' }))
  expect(useBoard.getState().future).toEqual([])
})

test('undo keeps the current view: panning is not a step', () => {
  const s = useBoard.getState()
  s.commit(addBlocks(s.doc, [block('a')]))
  useBoard.getState().quiet({ ...useBoard.getState().doc, view: { x: 500, y: 0, zoom: 2 } })
  useBoard.getState().undo()
  expect(useBoard.getState().doc.view).toEqual({ x: 500, y: 0, zoom: 2 })
  expect(useBoard.getState().doc.blocks).toEqual([])
})

test('removing a block takes its connectors with it', () => {
  const doc = { ...addBlocks(emptyDoc(), [block('a'), block('b', 400)]), edges: [{ id: 'e', source: 'a', target: 'b' }] }
  const out = removeBlocks(doc, new Set(['a']))
  expect(out.blocks.map((b) => b.id)).toEqual(['b'])
  expect(out.edges).toEqual([])
})

test('a new block never lands on top of another', () => {
  const doc = addBlocks(emptyDoc(), [block('a', 0, 0)])
  const at = freeSpot(doc, { x: 0, y: 0 }, { w: 200, h: 100 })
  const overlaps = at.x < 200 + 32 && at.x + 200 + 32 > 0 && at.y < 100 + 32 && at.y + 100 + 32 > 0
  expect(overlaps).toBe(false)
  expect(freeSpot(emptyDoc(), { x: 5, y: 7 }, { w: 10, h: 10 })).toEqual({ x: 5, y: 7 })
})
