import type { BoardDoc, BoardInfo, BlockType } from './types'

export type BoardSummary = { id: string; title: string; conversation_id: string; updated_at: string; blocks: { id: string; type: BlockType; x: number; y: number; w: number; h: number }[] }

export class StaleBoard extends Error {}

async function ok<T>(r: Response): Promise<T> {
  if (r.status === 409) throw new StaleBoard('This board changed in another tab.')
  if (!r.ok) {
    const detail = (await r.json().catch(() => null))?.detail
    throw new Error(typeof detail === 'string' ? detail : `board request failed (${r.status})`)
  }
  return r.status === 204 ? (undefined as T) : r.json()
}

const json = (method: string, body: unknown) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

export const listBoards = () => fetch('/api/boards').then((r) => ok<BoardSummary[]>(r))
export const createBoard = (title?: string) => fetch('/api/boards', json('POST', { title: title || 'Untitled board' })).then((r) => ok<BoardInfo>(r))
export const getBoard = (id: string) => fetch(`/api/boards/${id}`).then((r) => ok<BoardInfo>(r))
export const saveBoard = (id: string, version: number, doc: BoardDoc, title?: string) =>
  fetch(`/api/boards/${id}`, json('PUT', { version, doc, title })).then((r) => ok<BoardInfo>(r))
export const deleteBoard = (id: string) => fetch(`/api/boards/${id}`, { method: 'DELETE' }).then((r) => ok<void>(r))
