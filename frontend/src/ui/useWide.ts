import { useSyncExternalStore } from 'react'

const query = '(min-width: 1024px)'
const subscribe = (cb: () => void) => { const m = matchMedia(query); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb) }

/** True on screens wide enough to put a visual beside the chat. */
export function useWide(): boolean {
  return useSyncExternalStore(subscribe, () => matchMedia(query).matches, () => true)
}
