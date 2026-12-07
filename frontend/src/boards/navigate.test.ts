import { expect, test } from 'vitest'
import { withQuote } from '../ui/SelectionAsk'
import { findBlocks, frameAround, nextInDirection, readingOrder } from './navigate'
import { emptyDoc, type Block, type BoardDoc } from './types'

const note = (id: string, x: number, y: number, text = id): Block => ({ id, type: 'note', x, y, w: 200, h: 100, data: { text } })
const doc = (blocks: Block[]): BoardDoc => ({ ...emptyDoc(), blocks })

test('arrow keys pick the nearest block straight ahead, and start near the middle', () => {
  const d = doc([note('a', 0, 0), note('right', 400, 10), note('far-right-low', 400, 600), note('below', 0, 300)])
  expect(nextInDirection(d, 'a', 'right', { x: 0, y: 0 })).toBe('right')
  expect(nextInDirection(d, 'a', 'down', { x: 0, y: 0 })).toBe('below')
  expect(nextInDirection(d, 'a', 'left', { x: 0, y: 0 })).toBeNull()
  expect(nextInDirection(d, null, 'right', { x: 500, y: 60 })).toBe('right')
})

test('reading order: frames left to right with their blocks, then loose blocks top to bottom', () => {
  const frame: Block = { id: 'f', type: 'frame', x: 1000, y: 0, w: 600, h: 400, data: { title: 'Plants' } }
  const d = doc([note('loose2', 0, 500), frame, note('in', 1100, 100), note('loose1', 0, 0)])
  expect(readingOrder(d).map((r) => `${r.block.id}:${r.depth}`)).toEqual(['f:0', 'in:1', 'loose1:0', 'loose2:0'])
})

test('find matches every word, and a frame needs two blocks', () => {
  const d = doc([note('a', 0, 0, 'Photosynthesis in leaves'), note('b', 300, 0, 'Respiration')])
  expect(findBlocks(d, 'leaves photo').map((m) => m.id)).toEqual(['a'])
  expect(findBlocks(d, '')).toEqual([])
  expect(frameAround(d, ['a'], 'x')).toBeNull()
  const f = frameAround(d, ['a', 'b'], 'Energy')!
  expect(f.x).toBeLessThan(0)
  expect(f.x + f.w).toBeGreaterThan(500)
})

test('a quote goes in as markdown quote lines before the learner words', () => {
  expect(withQuote('line one\nline two', 'why?')).toBe('> line one\n> line two\n\nwhy?')
  expect(withQuote('just this', '  ')).toBe('> just this')
})
