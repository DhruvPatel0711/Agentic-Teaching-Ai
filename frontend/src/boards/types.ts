// The board document. The backend (app/board_doc.py) checks the same rules on every save.
export type BlockType = 'note' | 'scene' | 'quiz' | 'practice' | 'choices' | 'math' | 'document' | 'file' | 'material' | 'image' | 'frame'

export interface Block {
  id: string
  type: BlockType
  x: number
  y: number
  w: number
  h: number
  parent?: string | null
  by?: 'user' | 'tutor'
  turn?: string | null
  status?: 'done' | 'streaming'
  data: Record<string, unknown>
}

export interface BoardEdge {
  id: string
  source: string
  target: string
  label?: string
  by?: 'user' | 'tutor'
}

export interface BoardDoc {
  schemaVersion: 1
  view: { x: number; y: number; zoom: number }
  blocks: Block[]
  edges: BoardEdge[]
}

export interface BoardInfo {
  id: string
  title: string
  conversation_id: string
  version: number
  doc: BoardDoc
}

export const emptyDoc = (): BoardDoc => ({ schemaVersion: 1, view: { x: 0, y: 0, zoom: 1 }, blocks: [], edges: [] })

/** Short random ids: unique within a board is all that is needed. */
export const newId = (prefix = 'b') => `${prefix}_${Math.random().toString(36).slice(2, 9)}`

/** Default sizes per block type. */
export const SIZE: Record<BlockType, { w: number; h: number }> = {
  note: { w: 420, h: 220 },
  scene: { w: 680, h: 560 },
  quiz: { w: 600, h: 720 }, // interactive cards get room by default
  practice: { w: 600, h: 600 },
  choices: { w: 520, h: 220 },
  math: { w: 560, h: 520 },
  document: { w: 560, h: 480 },
  file: { w: 380, h: 110 },
  material: { w: 360, h: 110 },
  image: { w: 420, h: 320 },
  frame: { w: 900, h: 700 },
}
