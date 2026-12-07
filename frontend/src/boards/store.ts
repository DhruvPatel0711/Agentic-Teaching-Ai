import { create } from 'zustand'
import type { Block, BoardDoc, BoardInfo } from './types'

const HISTORY = 100
const COALESCE_MS = 2500 // typing in one note within this time is one undo step

type Entry = { doc: BoardDoc; key?: string; at: number }

export interface BoardState {
  info: BoardInfo | null
  doc: BoardDoc
  past: Entry[]
  future: BoardDoc[]
  dirty: boolean
  error: string | null
  /** The tutor turn in progress: all its changes are one undo step, and undo waits for it. */
  turn: string | null
  setTurn: (turn: string | null) => void
  load: (info: BoardInfo) => void
  /** A change worth undoing. `key` merges rapid edits of the same thing (typing) into one step. */
  commit: (next: BoardDoc, key?: string) => void
  /** A change not worth an undo step (the view moving). */
  quiet: (next: BoardDoc) => void
  undo: () => void
  redo: () => void
  /** The server accepted `sent` as `version`; still dirty if the board changed since. */
  saved: (version: number, sent: BoardDoc, title: string) => void
  setError: (e: string | null) => void
}

export const useBoard = create<BoardState>((set, get) => ({
  info: null,
  doc: { schemaVersion: 1, view: { x: 0, y: 0, zoom: 1 }, blocks: [], edges: [] },
  past: [],
  future: [],
  dirty: false,
  error: null,
  turn: null,
  setTurn: (turn) => set({ turn }),
  load: (info) => set({ info, doc: info.doc, past: [], future: [], dirty: false, error: null }),
  commit: (next, key) => {
    const { doc, past } = get()
    if (next === doc) return
    const last = past[past.length - 1]
    const now = Date.now()
    const merge = !!key && last?.key === key && (key === get().turn || now - last.at < COALESCE_MS)
    const nextPast = merge ? [...past.slice(0, -1), { ...last, at: now }] : [...past, { doc, key, at: now }].slice(-HISTORY)
    set({ doc: next, past: nextPast, future: [], dirty: true })
  },
  quiet: (next) => set({ doc: next, dirty: true }),
  undo: () => {
    const { doc, past, future, turn } = get()
    if (turn) return // finish or stop the answer first
    const last = past[past.length - 1]
    if (!last) return
    set({ doc: { ...last.doc, view: doc.view }, past: past.slice(0, -1), future: [doc, ...future], dirty: true })
  },
  redo: () => {
    const { doc, past, future, turn } = get()
    if (turn) return
    const next = future[0]
    if (!next) return
    set({ doc: { ...next, view: doc.view }, past: [...past, { doc, at: Date.now() }], future: future.slice(1), dirty: true })
  },
  saved: (version, sent, title) => set((s) => ({ info: s.info && { ...s.info, version, title, doc: sent }, dirty: s.doc !== sent })),
  setError: (error) => set({ error }),
}))

// ---- pure helpers on a document -----------------------------------------------------------

export function addBlocks(doc: BoardDoc, blocks: Block[]): BoardDoc {
  return { ...doc, blocks: [...doc.blocks, ...blocks] }
}

export function patchBlock(doc: BoardDoc, id: string, patch: Partial<Block>): BoardDoc {
  return { ...doc, blocks: doc.blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)) }
}

export function patchData(doc: BoardDoc, id: string, data: Record<string, unknown>): BoardDoc {
  return { ...doc, blocks: doc.blocks.map((b) => (b.id === id ? { ...b, data: { ...b.data, ...data } } : b)) }
}

export function removeBlocks(doc: BoardDoc, ids: Set<string>): BoardDoc {
  return {
    ...doc,
    blocks: doc.blocks.filter((b) => !ids.has(b.id)).map((b) => (b.parent && ids.has(b.parent) ? { ...b, parent: null } : b)),
    edges: doc.edges.filter((e) => !ids.has(e.source) && !ids.has(e.target)),
  }
}

/** A free spot for a new block near a point: the point itself, else rightwards then downwards. */
export function freeSpot(doc: BoardDoc, at: { x: number; y: number }, size: { w: number; h: number }, gap = 32): { x: number; y: number } {
  const hits = (x: number, y: number) =>
    doc.blocks.some((b) => x < b.x + b.w + gap && x + size.w + gap > b.x && y < b.y + b.h + gap && y + size.h + gap > b.y)
  for (let ring = 0; ring < 12; ring++) {
    for (const [dx, dy] of [[ring, 0], [0, ring], [ring, ring]]) {
      const x = at.x + dx * (size.w / 2 + gap)
      const y = at.y + dy * (size.h / 2 + gap)
      if (!hits(x, y)) return { x: Math.round(x), y: Math.round(y) }
    }
  }
  return { x: Math.round(at.x), y: Math.round(at.y) }
}
