import { useEffect, useState } from 'react'

/** Boards need room to move around; on a phone the same work is in the chat view. */
export function PhoneNotice({ boardId }: { boardId: string | null }) {
  const [chat, setChat] = useState<string | null>(null)
  useEffect(() => {
    if (!boardId) return
    fetch(`/api/boards/${boardId}`).then((r) => (r.ok ? r.json() : null)).then((b) => setChat(b?.conversation_id ?? null)).catch(() => {})
  }, [boardId])
  return (
    <main className="profile phone-notice">
      <h1>Boards need a bigger screen</h1>
      <p className="hint">Boards are made for tablets and computers. On a phone, the same questions, answers and visuals are in the chat.</p>
      <a className="btn primary" href="#/" onClick={() => { if (chat) sessionStorage.setItem('open-chat', chat) }}>{chat ? 'Open this board as a chat' : 'Go to the chat'}</a>
    </main>
  )
}
