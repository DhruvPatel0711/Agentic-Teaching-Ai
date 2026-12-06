import { reflectOn } from '../profile/api'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Scene } from '../engine/schema/types.generated'
import {
  type DetourStep,
  fetchConversations,
  fetchMessages,
  openSocket,
  type ChatMessage,
  type ConversationSummary,
  type ActivityStep,
  type ServerEvent,
  type Source,
} from './socket'

export function useChat() {
  const [conversations, setConversations] = useState<ConversationSummary[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [streaming, setStreaming] = useState(false)
  const [connected, setConnected] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [detour, setDetour] = useState<{ steps: DetourStep[]; n: number } | null>(null)
  const [pointer, setPointer] = useState<{ ids: string[]; n: number } | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const pendingSources = useRef<Source[] | null>(null)
  const pendingActivity = useRef<ActivityStep[]>([])
  const pendingLesson = useRef<Scene | null>(null)
  const ws = useRef<WebSocket | null>(null)
  const activeRef = useRef<string | null>(null)
  useEffect(() => {
    activeRef.current = activeId
  }, [activeId])

  // closing the tab also ends a session
  useEffect(() => {
    const bye = () => activeRef.current && reflectOn(activeRef.current, true)
    addEventListener('pagehide', bye)
    return () => removeEventListener('pagehide', bye)
  }, [])

  const refreshList = useCallback(() => {
    fetchConversations().then(setConversations).catch((e) => setError(String(e)))
  }, [])

  const onEvent = useCallback(
    (e: ServerEvent) => {
      if (e.type === 'conversation') {
        setActiveId(e.id)
      } else if (e.type === 'status') {
        setStatus(e.text)
      } else if (e.type === 'activity') {
        pendingActivity.current = [...pendingActivity.current, { agent: e.agent, text: e.text }]
        setStatus(e.text)
      } else if (e.type === 'insert_steps') {
        setDetour((d) => ({ steps: e.steps, n: (d?.n ?? 0) + 1 }))
      } else if (e.type === 'highlight') {
        setPointer((p) => ({ ids: e.ids, n: (p?.n ?? 0) + 1 }))
      } else if (e.type === 'lesson') {
        pendingLesson.current = e.scene
        setPointer(null)
        // Show the lesson at once; the Tutor's words follow.
        setMessages((m) =>
          m.some((x) => x.id === 'streaming')
            ? m.map((x) => (x.id === 'streaming' ? { ...x, lesson: e.scene } : x))
            : [...m, { id: 'streaming', role: 'assistant', content: '', lesson: e.scene, activity: pendingActivity.current }],
        )
      } else if (e.type === 'sources') {
        pendingSources.current = e.items
      } else if (e.type === 'reset') {
        // The Tutor said something and then called a tool: that text is not the final answer.
        setMessages((m) => m.filter((x) => x.id !== 'streaming'))
      } else if (e.type === 'token') {
        setStatus(null)
        setMessages((m) => {
          const last = m[m.length - 1]
          if (last?.role === 'assistant' && last.id === 'streaming') {
            return [...m.slice(0, -1), { ...last, content: last.content + e.text }]
          }
          return [
            ...m,
            {
              id: 'streaming',
              role: 'assistant',
              content: e.text,
              sources: pendingSources.current,
              activity: pendingActivity.current,
              lesson: pendingLesson.current,
            },
          ]
        })
      } else if (e.type === 'message_done') {
        setMessages((m) =>
          m.map((x) =>
            x.id === 'streaming'
              ? { ...x, id: e.message_id, provider: e.provider, model: e.model, fallback_used: e.fallback_used }
              : x,
          ),
        )
        setStreaming(false)
        setStatus(null)
        pendingSources.current = null
        pendingLesson.current = null
        pendingActivity.current = []
        refreshList()
      } else if (e.type === 'error') {
        setError(e.message)
        setStreaming(false)
        setStatus(null)
        pendingSources.current = null
        pendingActivity.current = []
        pendingLesson.current = null
      }
    },
    [refreshList],
  )

  useEffect(() => {
    let closed = false
    let retry: number | undefined
    const connect = () => {
      const sock = openSocket(onEvent, () => {
        setConnected(false)
        if (!closed) retry = window.setTimeout(connect, 1500)
      })
      sock.onopen = () => setConnected(true)
      ws.current = sock
    }
    connect()
    refreshList()
    return () => {
      closed = true
      window.clearTimeout(retry)
      ws.current?.close()
    }
  }, [onEvent, refreshList])

  const send = useCallback((content: string) => {
    if (!ws.current || ws.current.readyState !== WebSocket.OPEN) {
      setError('Not connected to the backend.')
      return
    }
    setError(null)
    setStreaming(true)
    setMessages((m) => [...m, { id: crypto.randomUUID(), role: 'user', content }])
    ws.current.send(
      JSON.stringify({ type: 'user_message', content, conversation_id: activeRef.current }),
    )
  }, [])

  const open = useCallback(async (id: string | null) => {
    // leaving a conversation: let the memory keeper read it (it skips anything already read)
    if (activeRef.current && activeRef.current !== id) reflectOn(activeRef.current)
    setActiveId(id)
    setError(null)
    setMessages(id ? await fetchMessages(id) : [])
  }, [])

  return { conversations, activeId, messages, streaming, connected, error, status, pointer, detour, send, open }
}
