import { useEffect } from 'react'
import { saveBoard, StaleBoard } from './api'
import { useBoard } from './store'

const QUIET_MS = 800
const TIMER_MS = 10 * 60 * 1000 // a restore point every ten minutes of work
const lastPoint = new Map<string, number>()

/** Saves the board a moment after it stops changing; a save that another tab overtook is reported. */
export function useAutosave() {
  const dirty = useBoard((s) => s.dirty)
  const doc = useBoard((s) => s.doc)
  const title = useBoard((s) => s.info?.title)
  useEffect(() => {
    if (!dirty) return
    const t = window.setTimeout(() => {
      const { info, doc: sent, saved, setError } = useBoard.getState()
      if (!info) return
      saveBoard(info.id, info.version, sent, info.title)
        .then((r) => {
          saved(r.version, sent, r.title)
          setError(null)
          const last = lastPoint.get(info.id)
          if (last === undefined) lastPoint.set(info.id, Date.now()) // start counting from the first save
          else if (Date.now() - last > TIMER_MS) {
            lastPoint.set(info.id, Date.now())
            void fetch(`/api/boards/${info.id}/snapshots`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason: 'timer', doc: sent }) })
          }
        })
        .catch((e) => setError(e instanceof StaleBoard ? e.message : `Not saved: ${e instanceof Error ? e.message : e}`))
    }, QUIET_MS)
    return () => window.clearTimeout(t)
  }, [dirty, doc, title])
}
