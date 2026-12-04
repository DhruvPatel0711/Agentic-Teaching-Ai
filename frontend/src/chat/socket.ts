// WebSocket protocol (design.md §11) — M0 subset.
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
  | { type: 'error'; message: string }

export type ChatMessage = {
  id: string
  role: 'user' | 'assistant'
  content: string
  provider?: string | null
  model?: string | null
  fallback_used?: boolean
}

export type ConversationSummary = { id: string; title: string; updated_at: string }

export function openSocket(onEvent: (e: ServerEvent) => void, onClose: () => void) {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws'
  const ws = new WebSocket(`${proto}://${location.host}/ws`)
  ws.onmessage = (m) => onEvent(JSON.parse(m.data) as ServerEvent)
  ws.onclose = onClose
  return ws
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
