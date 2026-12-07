// A question asked on a board, as pure changes to the board document. The hook in useBoardChat
// feeds server events into these; keeping them pure makes the whole turn easy to test.
import type { Card } from '../chat/socket'
import type { Scene } from '../engine/schema/types.generated'
import { addBlocks, freeSpot, patchData, removeBlocks } from './store'
import { newId, SIZE, type Block, type BlockType, type BoardDoc } from './types'

export type BoardOp =
  | { op: 'add_note'; id: string; text: string; near: string | null }
  | { op: 'update_note'; id: string; text: string }
  | { op: 'move'; id: string; near: string }
  | { op: 'connect'; id: string; source: string; target: string; label: string }
  | { op: 'group'; id: string; ids: string[]; title: string }
  | { op: 'delete'; id: string }

const GAP = 60

/** Right of the anchor first, then below it: the spot is free of other blocks. */
export function beside(doc: BoardDoc, anchorId: string | null, size: { w: number; h: number }): { x: number; y: number } {
  const a = doc.blocks.find((b) => b.id === anchorId)
  if (!a) return freeSpot(doc, { x: 0, y: 0 }, size)
  const right = { x: a.x + a.w + GAP, y: a.y }
  return freeSpot(doc, right, size)
}

/** One block per turn: the learner's question on top, the tutor's work folded under it, then the answer. */
export function startTurn(doc: BoardDoc, question: string, near: { x: number; y: number }, turn: string): { doc: BoardDoc; answerId: string } {
  const size = { w: 480, h: 320 }
  const at = freeSpot(doc, near, size)
  const a: Block = { id: newId('a'), type: 'note', x: at.x, y: at.y, ...size, by: 'tutor', turn, status: 'streaming', data: { question, text: '', format: 'markdown', role: 'answer' } }
  return { doc: addBlocks(doc, [a]), answerId: a.id }
}

/** What the tutor did on the way to the answer (looked things up, checked a scene): folded under the question. */
export const addStep = (doc: BoardDoc, answerId: string, text: string): BoardDoc => {
  const a = doc.blocks.find((b) => b.id === answerId)
  const steps = (a?.data.steps as string[] | undefined) ?? []
  return steps.at(-1) === text ? doc : patchData(doc, answerId, { steps: [...steps, text].slice(-20) })
}

export const appendAnswer = (doc: BoardDoc, answerId: string, text: string): BoardDoc => {
  const a = doc.blocks.find((b) => b.id === answerId)
  return patchData(doc, answerId, { text: String(a?.data.text ?? '') + text })
}

const CARD_TYPE: Record<string, BlockType> = { quiz: 'quiz', practice: 'practice', choices: 'choices', math: 'math', document: 'document', file: 'file' }

/** Something the tutor made (a visual or a card) becomes a block beside its answer. */
export function addMade(doc: BoardDoc, answerId: string, made: { scene: Scene } | { card: Card }, turn: string): { doc: BoardDoc; id: string } {
  const type: BlockType = 'scene' in made ? 'scene' : CARD_TYPE[made.card.kind] ?? 'document'
  const size = SIZE[type]
  const at = beside(doc, answerId, size)
  const id = newId()
  const block: Block = { id, type, x: at.x, y: at.y, ...size, by: 'tutor', turn, data: 'scene' in made ? { scene: made.scene } : { card: made.card } }
  const out = addBlocks(doc, [block])
  const label = type === 'quiz' || type === 'practice' ? 'quiz for' : 'shows'
  return { doc: { ...out, edges: [...out.edges, { id: newId('e'), source: answerId, target: id, label, by: 'tutor' }] }, id }
}

/** The tutor's checked board operations (see app/agent/tools.py _board_ops). */
export function applyOps(doc: BoardDoc, ops: BoardOp[], anchorId: string, turn: string): { doc: BoardDoc; touched: string[] } {
  let out = doc
  const touched: string[] = []
  for (const o of ops) {
    if (o.op === 'add_note') {
      const size = SIZE.note
      const at = beside(out, o.near ?? anchorId, size)
      out = addBlocks(out, [{ id: o.id, type: 'note', x: at.x, y: at.y, ...size, by: 'tutor', turn, data: { text: o.text, format: 'markdown' } }])
      touched.push(o.id)
    } else if (o.op === 'update_note') {
      // the tutor writes markdown; drop the rich-text copy so the new text is what shows
      out = { ...out, blocks: out.blocks.map((b) => (b.id === o.id ? { ...b, data: { ...b.data, text: o.text, format: 'markdown', doc: undefined } } : b)) }
      touched.push(o.id)
    } else if (o.op === 'move') {
      const b = out.blocks.find((x) => x.id === o.id)
      if (!b) continue
      const rest = { ...out, blocks: out.blocks.filter((x) => x.id !== o.id) }
      const at = beside(rest, o.near, b)
      out = { ...out, blocks: out.blocks.map((x) => (x.id === o.id ? { ...x, ...at } : x)) }
      touched.push(o.id)
    } else if (o.op === 'connect') {
      if (!out.blocks.some((b) => b.id === o.source) || !out.blocks.some((b) => b.id === o.target)) continue
      out = { ...out, edges: [...out.edges, { id: o.id, source: o.source, target: o.target, label: o.label, by: 'tutor' }] }
    } else if (o.op === 'group') {
      const members = out.blocks.filter((b) => o.ids.includes(b.id))
      if (members.length < 2) continue
      const pad = 40
      const x = Math.min(...members.map((b) => b.x)) - pad, y = Math.min(...members.map((b) => b.y)) - pad - 30
      const w = Math.max(...members.map((b) => b.x + b.w)) - x + pad, h = Math.max(...members.map((b) => b.y + b.h)) - y + pad
      // the frame goes first so it is drawn behind its members
      out = { ...out, blocks: [{ id: o.id, type: 'frame', x, y, w, h, by: 'tutor', turn, data: { title: o.title } }, ...out.blocks] }
      touched.push(o.id)
    } else if (o.op === 'delete') {
      out = removeBlocks(out, new Set([o.id]))
    }
  }
  return { doc: out, touched }
}
