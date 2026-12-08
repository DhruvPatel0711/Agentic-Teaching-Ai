// Files dropped into a chat or a board: each is uploaded to the chat's materials and read in the
// background; the learner sees each file's state and, if it cannot be read, why.
import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchChatDocuments, type DocumentInfo } from './socket'

export type Import = { key: string; name: string; size?: number; progress?: number; state: 'uploading' | 'reading' | 'ready' | 'failed'; detail?: string; doc?: DocumentInfo }

/** Pictures the vision model can look at straight away (the rest are read into materials). */
export const isPicture = (f: File) => /^image\/(jpeg|png|webp)$/.test(f.type)

/** XHR rather than fetch: only XHR reports how much of the file has gone up. */
function upload(conversationId: string, file: File, onProgress: (percent: number) => void): Promise<DocumentInfo> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `/api/conversations/${conversationId}/documents`)
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100)) }
    xhr.onerror = () => reject(new Error('The upload did not reach the app. Check that it is running.'))
    xhr.onload = () => {
      let body: { detail?: unknown } | null = null
      try { body = JSON.parse(xhr.responseText) } catch { /* not JSON */ }
      if (xhr.status >= 200 && xhr.status < 300) return resolve(body as DocumentInfo)
      const detail = body?.detail
      reject(new Error(xhr.status === 413 ? 'It is larger than 50 MB.' : typeof detail === 'string' ? detail : `Upload failed (${xhr.status}).`))
    }
    const form = new FormData()
    form.set('file', file)
    xhr.send(form)
  })
}

const plain = (error: string | null | undefined) =>
  !error ? 'It could not be read.' : /^[A-Z][a-zA-Z]+Error:/.test(error) ? 'It could not be read (the file may be damaged or protected).' : `${error[0].toUpperCase()}${error.slice(1)}.`

export function useImports(ensureConversation: () => Promise<string>, onReady?: (doc: DocumentInfo) => void) {
  const [items, setItems] = useState<Import[]>([])
  const chat = useRef<string | null>(null)
  const set = (key: string, patch: Partial<Import>) => setItems((all) => all.map((i) => (i.key === key ? { ...i, ...patch } : i)))

  const add = useCallback(async (files: File[]) => {
    const id = await ensureConversation()
    chat.current = id
    for (const file of files) {
      const key = crypto.randomUUID()
      setItems((all) => [...all, { key, name: file.name, size: file.size, state: 'uploading' }])
      try {
        const doc = await upload(id, file, (progress) => set(key, { progress }))
        set(key, { state: 'reading', doc })
      } catch (e) {
        set(key, { state: 'failed', detail: e instanceof Error ? e.message : String(e) })
      }
    }
  }, [ensureConversation])

  // follow the files being read until each is ready or has failed
  const reading = items.some((i) => i.state === 'reading')
  useEffect(() => {
    if (!reading || !chat.current) return
    const id = chat.current
    const timer = window.setInterval(() => {
      void fetchChatDocuments(id).then((docs) => {
        const byId = new Map(docs.map((d) => [d.id, d]))
        setItems((all) => all.map((i) => {
          const d = i.doc && byId.get(i.doc.id)
          if (i.state !== 'reading' || !d || d.status === 'processing') return i
          if (d.status === 'ready') { onReady?.(d); return { ...i, state: 'ready', doc: d, detail: `${d.n_chunks} part${d.n_chunks === 1 ? '' : 's'}` } }
          return { ...i, state: 'failed', doc: d, detail: plain(d.error) }
        }))
      }).catch(() => {})
    }, 1500)
    return () => window.clearInterval(timer)
  }, [reading, onReady])

  const dismiss = (key: string) => setItems((all) => all.filter((i) => i.key !== key))
  return { items, add, dismiss }
}
