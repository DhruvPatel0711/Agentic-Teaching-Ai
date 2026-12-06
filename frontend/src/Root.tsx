import { useSyncExternalStore } from 'react'
import App from './App.tsx'
import { Lab } from './lab/Lab.tsx'

// Two pages, chosen by the address after "#": the chat (default) and the visual lab.
export default function Root() {
  const hash = useSyncExternalStore(
    (fn) => {
      addEventListener('hashchange', fn)
      return () => removeEventListener('hashchange', fn)
    },
    () => location.hash,
  )
  return hash.startsWith('#/lab') ? <Lab /> : <App />
}
