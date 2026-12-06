import { useSyncExternalStore } from 'react'
import App from './App.tsx'
import { Lab } from './lab/Lab.tsx'
import type { LabSceneName } from './lab/scenes.ts'

// Two pages, chosen by the address after "#": the chat (default) and the visual lab.
export default function Root() {
  const hash = useSyncExternalStore(
    (fn) => {
      addEventListener('hashchange', fn)
      return () => removeEventListener('hashchange', fn)
    },
    () => location.hash,
  )
  if (!hash.startsWith('#/lab')) return <App />
  const name: LabSceneName = hash.startsWith('#/lab/dns') ? 'dns' : 'queueing'
  return <Lab key={name} name={name} />
}
