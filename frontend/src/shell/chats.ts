// The list of chats, shared by the navbar (on every page) and the chat page.
import { create } from 'zustand'
import { fetchConversations, type ConversationSummary } from '../chat/socket'

export const useChats = create<{ list: ConversationSummary[]; refresh: () => void }>((set) => ({
  list: [],
  refresh: () => void fetchConversations().then((list) => set({ list })).catch(() => {}),
}))

/** `#/c/<id>` opens a chat; `#/` is a new one. */
export const chatHref = (id: string | null) => (id ? `#/c/${id}` : '#/')
export const chatIdFrom = (hash: string) => /^#\/c\/([0-9a-f-]{36})/.exec(hash)?.[1] ?? null
