import { lazy, Suspense, useSyncExternalStore } from 'react'
import App from './App.tsx'
import { Nav } from './shell/Nav'

const BoardsHome = lazy(() => import('./boards/BoardsHome').then((m) => ({ default: m.BoardsHome })))
const BoardPage = lazy(() => import('./boards/BoardPage').then((m) => ({ default: m.BoardPage })))
const Review = lazy(() => import('./review/Review').then((m) => ({ default: m.Review })))
const PhoneNotice = lazy(() => import('./boards/PhoneNotice').then((m) => ({ default: m.PhoneNotice })))
const Spike = lazy(() => import('./boards/spike/Spike').then((m) => ({ default: m.Spike })))
import { usePalette, useTheme } from './ui/theme'
import { LAB_SCENES } from './lab/scenes'
import { Gallery } from './lab/Gallery'
import { Library } from './library/Library'
import { SavedScene } from './lab/SavedScene'
import { Profile } from './profile/Profile'
import { Lab } from './lab/Lab.tsx'
import type { LabSceneName } from './lab/scenes.ts'
import { ErrorBoundary } from './ui/ErrorBoundary'
import { Toaster } from './ui/Toast'

export default function Root() {
  return <><Nav /><div className="page"><ErrorBoundary what="This page"><Page /></ErrorBoundary></div><Toaster /></>
}

// Pages, chosen by the address after "#": a chat (default, or #/c/<id>), boards, scenes and the rest.
function Page() {
  useTheme() // the colour choice applies to every page, not only the chat
  usePalette()
  const hash = useSyncExternalStore(
    (fn) => {
      addEventListener('hashchange', fn)
      return () => removeEventListener('hashchange', fn)
    },
    () => location.hash,
  )
  if (hash.startsWith('#/review')) return <Suspense fallback={null}><Review /></Suspense>
  const phone = typeof matchMedia !== 'undefined' && matchMedia('(max-width: 767px) and (pointer: coarse)').matches // a phone; a narrow desktop window can still use boards
  if (phone && (hash.startsWith('#/boards') || hash.startsWith('#/board/'))) {
    return <Suspense fallback={null}><PhoneNotice boardId={/^#\/board\/([0-9a-f-]{36})/.exec(hash)?.[1] ?? null} /></Suspense>
  }
  if (hash.startsWith('#/boards')) return <Suspense fallback={null}><BoardsHome /></Suspense>
  const board = /^#\/board\/([0-9a-f-]{36})/.exec(hash)
  if (board) return <Suspense fallback={null}><BoardPage key={board[1]} id={board[1]} /></Suspense>
  if (hash.startsWith('#/spike')) return <Suspense fallback={null}><Spike /></Suspense>
  if (hash.startsWith('#/profile')) return <Profile />
  if (hash.startsWith('#/gallery')) return <Gallery />
  if (hash.startsWith('#/library')) return <Library />
  const saved = /^#\/lab\/saved\/([0-9a-f-]{36})$/.exec(hash)
  if (saved) return <SavedScene key={saved[1]} id={saved[1]} />
  if (!hash.startsWith('#/lab')) return <App />
  const name: LabSceneName =
    (Object.keys(LAB_SCENES) as LabSceneName[]).find((n) => n !== 'queueing' && hash.startsWith(LAB_SCENES[n].href)) ?? 'queueing'
  return <Lab key={name} name={name} />
}
