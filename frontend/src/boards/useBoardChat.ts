import { useCallback, useEffect, useRef, useState } from 'react'
import { openSocket, type ServerEvent } from '../chat/socket'
import { saveBoard } from './api'
import { useChats } from '../shell/chats'
import { patchBlock, patchData, useBoard } from './store'
import { addMade, addStep, appendAnswer, applyOps, startTurn, type BoardOp } from './turn'
import { newId, type BoardDoc } from './types'

type Extra = { type: 'board_context'; seen: string[] } | { type: 'board_ops'; ops: BoardOp[]; snapshot: boolean }

/** Asking the tutor from a board: one socket, one turn at a time, everything the turn does lands on the board as one undo step. */
export function useBoardChat(onNewBlock: (id: string) => void) {
  const ws = useRef<WebSocket | null>(null)
  const turn = useRef<{ id: string; answerId: string; snapshotted: boolean } | null>(null)
  const [connected, setConnected] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const busy = useBoard((s) => s.turn !== null)

  const change = (fn: (doc: BoardDoc) => BoardDoc) => {
    const s = useBoard.getState()
    if (!turn.current) return
    s.commit(fn(s.doc), `turn:${turn.current.id}`)
  }

  const finish = useCallback(() => {
    const t = turn.current
    if (!t) return
    change((d) => patchBlock(d, t.answerId, { status: 'done' }))
    turn.current = null
    useBoard.getState().setTurn(null)
    useChats.getState().setAnswering(null)
    setStatus(null)
  }, [])

  const onEvent = useCallback((raw: ServerEvent | Extra) => {
    const t = turn.current
    if (!t) return
    const e = raw as ServerEvent | Extra
    switch (e.type) {
      case 'token': setStatus(null); change((d) => appendAnswer(d, t.answerId, e.text)); break
      case 'reset': change((d) => patchData(d, t.answerId, { text: '' })); break
      case 'status': setStatus(e.text); break
      case 'activity': setStatus(e.text); change((d) => addStep(d, t.answerId, e.text)); break
      case 'board_context': change((d) => patchData(d, t.answerId, { saw: e.seen })); break
      case 'lesson': {
        let id = ''
        change((d) => { const r = addMade(d, t.answerId, { scene: e.scene }, t.id); id = r.id; return r.doc })
        if (id) onNewBlock(id)
        break
      }
      case 'card': {
        let id = ''
        change((d) => { const r = addMade(d, t.answerId, { card: e.card }, t.id); id = r.id; return r.doc })
        if (id) onNewBlock(id)
        break
      }
      case 'board_ops': {
        const s = useBoard.getState()
        if (e.snapshot && !t.snapshotted && s.info) {
          t.snapshotted = true // a restore point of the board as it was before the tutor changed it
          void fetch(`/api/boards/${s.info.id}/snapshots`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason: 'tutor', doc: s.doc }) })
        }
        let touched: string[] = []
        change((d) => { const r = applyOps(d, e.ops, t.answerId, t.id); touched = r.touched; return r.doc })
        if (touched.length) onNewBlock(touched[touched.length - 1])
        break
      }
      case 'message_done': change((d) => patchData(d, t.answerId, { message_id: e.message_id })); finish(); break
      case 'error':
        change((d) => patchData(d, t.answerId, { error: e.message }))
        finish()
        break
    }
  }, [finish, onNewBlock])

  useEffect(() => {
    let closed = false
    let retry: number | undefined
    const connect = () => {
      const sock = openSocket(onEvent as (e: ServerEvent) => void, () => {
        setConnected(false)
        if (turn.current) onEvent({ type: 'error', message: 'the connection dropped' })
        if (!closed) retry = window.setTimeout(connect, 1500)
      })
      sock.onopen = () => setConnected(true)
      ws.current = sock
    }
    connect()
    return () => { closed = true; window.clearTimeout(retry); ws.current?.close() }
  }, [onEvent])

  /** Ask about the selected blocks (or what is in view). The board is saved first so the tutor sees it as it is. */
  const ask = useCallback(async (question: string, selected: string[], center: { x: number; y: number }) => {
    const s = useBoard.getState()
    if (!s.info || turn.current || !ws.current || ws.current.readyState !== WebSocket.OPEN) return false
    const id = newId('t')
    s.setTurn(id)
    useChats.getState().setAnswering(s.info.conversation_id)
    turn.current = { id, answerId: '', snapshotted: false }
    let answerId = ''
    s.commit(((d) => { const r = startTurn(d, question, center, id); answerId = r.answerId; return r.doc })(s.doc), `turn:${id}`)
    turn.current.answerId = answerId
    onNewBlock(answerId)
    setStatus('Thinking…')
    try {
      const now = useBoard.getState()
      const saved = await saveBoard(now.info!.id, now.info!.version, now.doc, now.info!.title)
      now.saved(saved.version, now.doc, saved.title)
    } catch {
      // the server will use the last saved board; the question still goes through
    }
    ws.current.send(JSON.stringify({
      type: 'user_message', content: question, board_id: s.info.id,
      selected: selected.filter((x) => x !== answerId), center: [center.x, center.y],
    }))
    return true
  }, [onNewBlock])

  return { ask, busy, status, connected }
}
