import { reflectOn } from '../profile/api'
import { chatHref, useChats } from '../shell/chats'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Scene } from '../engine/schema/types.generated'
import {
  type DetourStep,
  createConversation,
  fetchMessages,
  openSocket,
  saveCards,
  type Card,
  type ChatMessage,
  type ConversationSummary,
  type ActivityStep,
  type ServerEvent,
  type Source,
} from './socket'

export function useChat() {
  const conversations: ConversationSummary[] = useChats((s) => s.list)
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
  const pendingCards = useRef<Card[]>([])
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

  const refreshList = useChats((s) => s.refresh)

  const onEvent = useCallback(
    (e: ServerEvent) => {
      if (e.type === 'conversation') {
        useChats.getState().setAnswering(e.id)
        activeRef.current = e.id // set now, so the address change below does not reopen the chat
        setActiveId(e.id)
        if (location.hash !== chatHref(e.id)) location.hash = chatHref(e.id)
        refreshList()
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
      } else if (e.type === 'card') {
        pendingCards.current = [...pendingCards.current, e.card]
        const cards = pendingCards.current
        setMessages((m) =>
          m.some((x) => x.id === 'streaming')
            ? m.map((x) => (x.id === 'streaming' ? { ...x, cards } : x))
            : [...m, { id: 'streaming', role: 'assistant', content: '', cards, activity: pendingActivity.current }],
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
              cards: pendingCards.current.length ? pendingCards.current : null,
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
        useChats.getState().setAnswering(null)
        setStatus(null)
        pendingSources.current = null
        pendingLesson.current = null
        pendingCards.current = []
        pendingActivity.current = []
        refreshList()
      } else if (e.type === 'error') {
        setError(e.message)
        setStreaming(false)
        useChats.getState().setAnswering(null)
        setStatus(null)
        pendingSources.current = null
        pendingActivity.current = []
        pendingLesson.current = null
        pendingCards.current = []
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

  const send = useCallback((content: string, images: { mime: string; data: string }[] = [], documents: string[] = []) => {
    if (!ws.current || ws.current.readyState !== WebSocket.OPEN) {
      setError('Not connected to the backend.')
      return
    }
    setError(null)
    setStreaming(true)
    useChats.getState().setAnswering(activeRef.current)
    setMessages((m) => [...m, { id: crypto.randomUUID(), role: 'user', content, images: images.length ? images : null }])
    ws.current.send(
      JSON.stringify({ type: 'user_message', content, conversation_id: activeRef.current, images, documents }),
    )
  }, [])

  const open = useCallback(async (id: string | null) => {
    // leaving a conversation: let the memory keeper read it (it skips anything already read)
    if (activeRef.current === id && id !== null) return // already open (a new chat just got its id)
    if (activeRef.current && activeRef.current !== id) reflectOn(activeRef.current)
    activeRef.current = id
    setActiveId(id)
    setError(null)
    setMessages(id ? await fetchMessages(id) : [])
  }, [])

  /** The conversation to attach materials to; the first upload in a new chat creates it. */
  const ensureConversation = useCallback(async () => {
    if (activeRef.current) return activeRef.current
    const id = await createConversation()
    activeRef.current = id
    setActiveId(id)
    history.replaceState(null, '', chatHref(id))
    dispatchEvent(new HashChangeEvent('hashchange'))
    refreshList()
    return id
  }, [refreshList])

  /** The learner acted on a card: keep the new state on the message and on the server. */
  const updateCard = useCallback((messageId: string, card: Card) => {
    setMessages((m) =>
      m.map((x) => {
        if (x.id !== messageId || !x.cards) return x
        const cards = x.cards.map((c) => (c.id === card.id ? card : c))
        if (messageId !== 'streaming') void saveCards(messageId, cards)
        return { ...x, cards }
      }),
    )
  }, [])

  return { ensureConversation, updateCard, conversations, activeId, messages, streaming, connected, error, status, pointer, detour, send, open }
}
