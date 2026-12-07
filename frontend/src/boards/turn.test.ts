import { expect, test } from 'vitest'
import type { Card } from '../chat/socket'
import { addMade, appendAnswer, applyOps, startTurn } from './turn'
import { emptyDoc, type BoardDoc } from './types'

const overlap = (doc: BoardDoc) =>
  doc.blocks.some((a, i) => doc.blocks.some((b, j) => i < j && a.type !== 'frame' && b.type !== 'frame' && a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y))

test('a question gets an answer beside it, joined by "answers", streaming until done', () => {
  const r = startTurn(emptyDoc(), 'Why is the sky blue?', { x: 0, y: 0 }, 't1')
  const q = r.doc.blocks.find((b) => b.id === r.questionId)!
  const a = r.doc.blocks.find((b) => b.id === r.answerId)!
  expect(a.x).toBeGreaterThan(q.x + q.w) // to the right
  expect(a.status).toBe('streaming')
  expect(r.doc.edges).toEqual([expect.objectContaining({ source: q.id, target: a.id, label: 'answers' })])
  const d = appendAnswer(appendAnswer(r.doc, a.id, 'Rayleigh '), a.id, 'scattering.')
  expect(d.blocks.find((b) => b.id === a.id)!.data.text).toBe('Rayleigh scattering.')
})

test('things the tutor makes land beside the answer without covering anything', () => {
  const r = startTurn(emptyDoc(), 'Quiz me', { x: 0, y: 0 }, 't1')
  const card = { id: 'c', kind: 'quiz', mode: 'choice', topic: 'x', question: 'Q?', key_points: [] } as Card
  const one = addMade(r.doc, r.answerId, { card }, 't1')
  const two = addMade(one.doc, r.answerId, { card }, 't1')
  expect(two.doc.blocks.filter((b) => b.type === 'quiz')).toHaveLength(2)
  expect(overlap(two.doc)).toBe(false)
  expect(two.doc.edges.filter((e) => e.label === 'quiz for')).toHaveLength(2)
})

test('board operations: add, rewrite, connect, group (frame behind), delete', () => {
  const r = startTurn(emptyDoc(), 'Tidy up', { x: 0, y: 0 }, 't1')
  const { doc } = applyOps(r.doc, [
    { op: 'add_note', id: 'n9', text: 'Summary', near: r.answerId },
    { op: 'update_note', id: r.questionId, text: 'Tidy up, please' },
    { op: 'connect', id: 'e9', source: 'n9', target: r.questionId, label: 'explains' },
    { op: 'group', id: 'f1', ids: [r.questionId, r.answerId], title: 'Turn one' },
    { op: 'delete', id: 'n9' },
  ], r.answerId, 't1')
  expect(doc.blocks[0]).toMatchObject({ id: 'f1', type: 'frame' })
  expect(doc.blocks.find((b) => b.id === r.questionId)!.data.text).toBe('Tidy up, please')
  expect(doc.blocks.some((b) => b.id === 'n9')).toBe(false)
  expect(doc.edges.some((e) => e.id === 'e9')).toBe(false) // went with the deleted note
})
