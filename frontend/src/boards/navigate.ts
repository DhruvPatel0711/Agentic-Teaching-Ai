// Moving around a board without a mouse: reading order, the next block in a direction, search,
// and a frame around chosen blocks. All pure, so they are tested directly.
import type { Block, BoardDoc } from './types'
import { newId } from './types'

export const EDGE_LABELS = ['answers', 'explains', 'example of', 'builds on', 'quiz for', 'shows', 'from material', 'related'] as const

export function blockTitle(b: Block): string {
  const d = b.data as Record<string, unknown>
  if (b.type === 'note') return String(d.question ?? d.text ?? '').replace(/[#*_`>]/g, '').trim().split('\n')[0].slice(0, 70) || 'Empty note'
  if (b.type === 'scene') return String((d.scene as { metadata?: { title?: string } })?.metadata?.title ?? 'Scene')
  if (b.type === 'frame' || b.type === 'material' || b.type === 'image') return String(d.title ?? b.type)
  const card = d.card as Record<string, unknown> | undefined
  return String(card?.question ?? card?.title ?? card?.topic ?? b.type).slice(0, 70)
}

const inside = (b: Block, f: Block) => b.x >= f.x && b.y >= f.y && b.x + b.w <= f.x + f.w && b.y + b.h <= f.y + f.h

/** Frames left to right with what they contain, then the loose blocks, each top to bottom then left to right. */
export function readingOrder(doc: BoardDoc): { block: Block; depth: number }[] {
  const byPos = (a: Block, b: Block) => (Math.abs(a.y - b.y) > 40 ? a.y - b.y : a.x - b.x)
  const frames = doc.blocks.filter((b) => b.type === 'frame').sort((a, b) => a.x - b.x || a.y - b.y)
  const placed = new Set<string>()
  const out: { block: Block; depth: number }[] = []
  for (const f of frames) {
    out.push({ block: f, depth: 0 })
    for (const b of doc.blocks.filter((x) => x.type !== 'frame' && !placed.has(x.id) && inside(x, f)).sort(byPos)) {
      out.push({ block: b, depth: 1 })
      placed.add(b.id)
    }
  }
  for (const b of doc.blocks.filter((x) => x.type !== 'frame' && !placed.has(x.id)).sort(byPos)) out.push({ block: b, depth: 0 })
  return out
}

/** The nearest block in a direction from the current one (or from the middle of the view). */
export function nextInDirection(doc: BoardDoc, fromId: string | null, dir: 'up' | 'down' | 'left' | 'right', centre: { x: number; y: number }): string | null {
  const blocks = doc.blocks.filter((b) => b.type !== 'frame')
  const from = blocks.find((b) => b.id === fromId)
  const cx = from ? from.x + from.w / 2 : centre.x
  const cy = from ? from.y + from.h / 2 : centre.y
  if (!from) {
    // nothing selected: start with the block nearest the middle of the view
    const nearest = blocks.sort((a, b) => Math.hypot(a.x + a.w / 2 - cx, a.y + a.h / 2 - cy) - Math.hypot(b.x + b.w / 2 - cx, b.y + b.h / 2 - cy))[0]
    return nearest?.id ?? null
  }
  let best: { id: string; score: number } | null = null
  for (const b of blocks) {
    if (b.id === from.id) continue
    const dx = b.x + b.w / 2 - cx
    const dy = b.y + b.h / 2 - cy
    const along = dir === 'right' ? dx : dir === 'left' ? -dx : dir === 'down' ? dy : -dy
    const across = dir === 'left' || dir === 'right' ? Math.abs(dy) : Math.abs(dx)
    if (along <= 0) continue
    const score = along + across * 2 // prefer blocks straight ahead
    if (!best || score < best.score) best = { id: b.id, score }
  }
  return best?.id ?? null
}

/** Blocks whose text matches every word typed, best first. */
export function findBlocks(doc: BoardDoc, query: string): { id: string; title: string; type: string }[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  return doc.blocks
    .map((b) => ({ b, text: `${blockTitle(b)} ${String((b.data as Record<string, unknown>).text ?? '')}`.toLowerCase() }))
    .filter(({ text }) => words.every((w) => text.includes(w)))
    .slice(0, 8)
    .map(({ b }) => ({ id: b.id, title: blockTitle(b), type: b.type }))
}

/** A frame drawn around at least two blocks, behind them. */
export function frameAround(doc: BoardDoc, ids: string[], title: string): Block | null {
  const members = doc.blocks.filter((b) => ids.includes(b.id) && b.type !== 'frame')
  if (members.length < 2) return null
  const pad = 40
  const x = Math.min(...members.map((b) => b.x)) - pad
  const y = Math.min(...members.map((b) => b.y)) - pad - 30
  const w = Math.max(...members.map((b) => b.x + b.w)) - x + pad
  const h = Math.max(...members.map((b) => b.y + b.h)) - y + pad
  return { id: newId('f'), type: 'frame', x, y, w, h, by: 'user', data: { title } }
}
