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
  | { type: 'card'; card: Card }
  | { type: 'highlight'; ids: string[] }
  | { type: 'insert_steps'; steps: DetourStep[] }
  | { type: 'sources'; items: Source[] }
  | { type: 'error'; message: string }

/** An interactive card the Tutor puts in the chat. What the learner did (picked, typed, hints opened) lives on the card. */
export type Problem = { question: string; hints: string[]; answer: string; explanation: string; hintsShown?: number; given?: string; correct?: boolean; revealed?: boolean }
/** One question of a quiz set: choice ones are checked in the page, short ones graded together on Submit. */
export type QuizItem = { mode: 'choice' | 'short'; question: string; key_points: string[]; options?: string[]; correct_index?: number; explanation?: string; picked?: number; text?: string; grade?: Grade }
export type Grade = { verdict: 'correct' | 'partially_correct' | 'incorrect'; feedback: string; misconception?: string | null }
export type Card =
  | { id: string; kind: 'quiz'; mode: 'choice' | 'short'; topic: string; question: string; key_points: string[]; options?: string[]; correct_index?: number; explanation?: string; picked?: number; text?: string; grade?: Grade }
  | { id: string; kind: 'quiz'; topic: string; questions: QuizItem[]; submitted?: boolean; mode?: undefined }
  | { id: string; kind: 'choices'; question: string; options: string[]; picked?: number }
  | { id: string; kind: 'practice'; topic: string; problems: Problem[] }
  | { id: string; kind: 'math'; operation: string; variable: string; input: string; result_latex: string; result_text: string; steps: { text: string; latex: string }[]; plot: string | null }
  | { id: string; kind: 'file'; name: string; size: number; file_id: string; skill: string }
  | { id: string; kind: 'document'; format: 'markdown' | 'docx' | 'pdf' | 'pptx'; title: string; markdown: string; slides?: { title: string; bullets: string[]; notes?: string }[] | null }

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
  cards?: Card[] | null
  images?: { mime: string; data: string }[] | null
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

export async function saveCards(messageId: string, cards: Card[]): Promise<void> {
  await fetch(`/api/messages/${messageId}/cards`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cards }) }).catch(() => {})
}

const post = (url: string, body: unknown) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

/** A multiple-choice answer was checked in the page; the profile still learns from it. */
export async function recordAnswer(topic: string, verdict: Grade['verdict'], conversationId: string | null): Promise<void> {
  await post('/api/cards/record', { topic, verdict, conversation_id: conversationId }).catch(() => {})
}

export async function gradeShort(card: { question: string; key_points: string[]; topic: string }, answer: string, conversationId: string | null): Promise<Grade> {
  const r = await post('/api/cards/grade-short', { question: card.question, key_points: card.key_points, topic: card.topic, answer, conversation_id: conversationId })
  if (!r.ok) throw new Error('grading failed')
  return r.json()
}

export async function gradeSet(topic: string, answers: { question: string; key_points: string[]; answer: string }[], conversationId: string | null): Promise<Grade[]> {
  const r = await post('/api/cards/grade-set', { topic, answers, conversation_id: conversationId })
  if (!r.ok) throw new Error((await r.json().catch(() => null))?.detail ?? 'grading failed')
  return (await r.json()).grades
}

export async function checkAnswer(answer: string, expected: string): Promise<boolean> {
  const r = await post('/api/cards/check', { answer, expected })
  if (!r.ok) throw new Error('check failed')
  return (await r.json()).correct
}

/** Ask the server for the file and hand it to the browser as a download. */
export async function downloadDocument(format: string, title: string, markdown: string, slides?: unknown): Promise<void> {
  const r = await post('/api/exports', { format, title, markdown, slides })
  if (!r.ok) throw new Error('export failed')
  const name = /filename="([^"]+)"/.exec(r.headers.get('content-disposition') ?? '')?.[1] ?? title
  const url = URL.createObjectURL(await r.blob())
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

// ---- materials belong to one conversation -------------------------------------------------------

async function ok(r: Response, what: string): Promise<Response> {
  if (r.ok) return r
  const detail = (await r.json().catch(() => null))?.detail
  throw new Error(typeof detail === 'string' ? detail : `${what} failed (${r.status})`)
}

/** An empty conversation, so materials can be added before the first message. */
export async function createConversation(): Promise<string> {
  const r = await ok(await fetch('/api/conversations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }), 'new chat')
  return (await r.json()).id
}

export async function fetchChatDocuments(conversationId: string): Promise<DocumentInfo[]> {
  return (await ok(await fetch(`/api/conversations/${conversationId}/documents`), 'materials')).json()
}

export async function uploadToChat(conversationId: string, input: File | string): Promise<void> {
  const body = new FormData()
  if (typeof input === 'string') body.set('url', input)
  else body.set('file', input)
  await ok(await fetch(`/api/conversations/${conversationId}/documents`, { method: 'POST', body }), 'upload')
}

export async function attachDocument(conversationId: string, documentId: string): Promise<void> {
  await ok(await fetch(`/api/conversations/${conversationId}/documents/${documentId}`, { method: 'PUT' }), 'add')
}

export async function detachDocument(conversationId: string, documentId: string): Promise<void> {
  await ok(await fetch(`/api/conversations/${conversationId}/documents/${documentId}`, { method: 'DELETE' }), 'remove')
}
