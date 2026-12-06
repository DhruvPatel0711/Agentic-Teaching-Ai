import { useSyncExternalStore } from 'react'
import App from './App.tsx'
import { useTheme } from './ui/theme'
import { LAB_SCENES } from './lab/scenes'
import { Gallery } from './lab/Gallery'
import { Profile } from './profile/Profile'
import { Lab } from './lab/Lab.tsx'
import type { LabSceneName } from './lab/scenes.ts'

// Two pages, chosen by the address after "#": the chat (default) and the visual lab.
export default function Root() {
  useTheme() // the colour choice applies to every page, not only the chat
  const hash = useSyncExternalStore(
    (fn) => {
      addEventListener('hashchange', fn)
      return () => removeEventListener('hashchange', fn)
    },
    () => location.hash,
  )
  if (hash.startsWith('#/profile')) return <Profile />
  if (hash.startsWith('#/gallery')) return <Gallery />
  if (!hash.startsWith('#/lab')) return <App />
  const name: LabSceneName =
    (Object.keys(LAB_SCENES) as LabSceneName[]).find((n) => n !== 'queueing' && hash.startsWith(LAB_SCENES[n].href)) ?? 'queueing'
  return <Lab key={name} name={name} />
}
