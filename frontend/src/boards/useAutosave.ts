import { useEffect } from 'react'
import { saveBoard, StaleBoard } from './api'
import { useBoard } from './store'

const QUIET_MS = 800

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
        .then((r) => { saved(r.version, sent, r.title); setError(null) })
        .catch((e) => setError(e instanceof StaleBoard ? e.message : `Not saved: ${e instanceof Error ? e.message : e}`))
    }, QUIET_MS)
    return () => window.clearTimeout(t)
  }, [dirty, doc, title])
}
