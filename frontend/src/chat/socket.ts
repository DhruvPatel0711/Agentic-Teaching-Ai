// Messages the backend sends over the WebSocket (and the REST shapes the UI reads).
import type { Scene } from '../engine/schema/types.generated'

export type ServerEvent =
  | { type: 'conversation'; id: string }
  | { type: 'token'; text: string }
  | {
      type: 'message_done'
      message_id: string
      provider: string | null
      model: string | null
      fallback_used: boolean
    }
  | { type: 'status'; text: string }
  | { type: 'activity'; agent: string; text: string }
  | { type: 'reset' }
  | { type: 'lesson'; scene: Scene }
  | { type: 'highlight'; ids: string[] }
  | { type: 'insert_steps'; steps: DetourStep[] }
  | { type: 'sources'; items: Source[] }
  | { type: 'error'; message: string }

export type DetourStep = { id: string; title: string; narration: string; actions: { type: 'highlight'; targets: string[] }[] }

export type Source = {
  n: number
  chunk_id: string
  document_id: string
  title: string
  heading_path: string
  page: number | null
}

export type ChatMessage = {
  id: string
  role: 'user' | 'assistant'
  content: string
  provider?: string | null
  model?: string | null
  fallback_used?: boolean
  sources?: Source[] | null
  activity?: ActivityStep[] | null
  lesson?: Scene | null
}

export type ActivityStep = { agent: string; text: string }

export type ConversationSummary = { id: string; title: string; updated_at: string }

export function openSocket(onEvent: (e: ServerEvent) => void, onClose: () => void) {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws'
  const ws = new WebSocket(`${proto}://${location.host}/ws`)
  ws.onmessage = (m) => onEvent(JSON.parse(m.data) as ServerEvent)
  ws.onclose = onClose
  return ws
}

/** Keep a lesson as the learner left it (with detour steps added). */
export async function saveLesson(messageId: string, scene: Scene): Promise<void> {
  await fetch(`/api/messages/${messageId}/lesson`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ scene }) }).catch(() => {})
}

export async function fetchConversations(): Promise<ConversationSummary[]> {
  const r = await fetch('/api/conversations')
  if (!r.ok) throw new Error(`conversations: ${r.status}`)
  return r.json()
}

export async function fetchMessages(id: string): Promise<ChatMessage[]> {
  const r = await fetch(`/api/conversations/${id}/messages`)
  if (!r.ok) throw new Error(`messages: ${r.status}`)
  return r.json()
}

export type DocumentInfo = {
  id: string
  kind: string
  title: string
  source: string
  status: 'processing' | 'ready' | 'failed'
  error: string | null
  n_chunks: number
}

export type Passage = {
  id: string
  title: string
  heading_path: string
  page: number | null
  text: string
}

export async function fetchDocuments(): Promise<DocumentInfo[]> {
  const r = await fetch('/api/documents')
  if (!r.ok) throw new Error(`documents: ${r.status}`)
  return r.json()
}

export async function uploadDocument(input: File | string): Promise<void> {
  const body = new FormData()
  if (typeof input === 'string') body.set('url', input)
  else body.set('file', input)
  const r = await fetch('/api/documents', { method: 'POST', body })
  if (!r.ok) {
    const detail = (await r.json().catch(() => null))?.detail
    throw new Error(typeof detail === 'string' ? detail : `upload failed (${r.status})`)
  }
}

export async function deleteDocument(id: string): Promise<void> {
  const r = await fetch(`/api/documents/${id}`, { method: 'DELETE' })
  if (!r.ok) throw new Error(`delete failed (${r.status})`)
}

export async function fetchPassage(chunkId: string): Promise<Passage> {
  const r = await fetch(`/api/chunks/${chunkId}`)
  if (!r.ok) throw new Error(`passage: ${r.status}`)
  return r.json()
}
