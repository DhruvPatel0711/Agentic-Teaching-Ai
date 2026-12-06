import { Binary, FlaskConical, GitFork, LineChart, Network, Sigma, type LucideIcon } from 'lucide-react'
import { LAB_SCENES, type LabSceneName } from './scenes'

const KIT_ICON: Record<string, LucideIcon> = { Systems: Network, Mathematics: Sigma, Algorithms: Binary, Mixed: FlaskConical }
const SCENE_ICON: Partial<Record<LabSceneName, LucideIcon>> = { quadratic: LineChart, dijkstra: GitFork }

/** Every scene the engine can draw, as cards. The same blocks the tutor composes in chat. */
export function Gallery() {
  const kits = [...new Set(Object.values(LAB_SCENES).map((s) => s.kit))]
  return (
    <main className="gallery">
      <a href="#/" className="back">← Back to chat</a>
      <h1>Visual lab</h1>
      <p className="hint">Hand-made examples of what the tutor can draw for you. In chat it builds new ones from the same parts, for whatever you ask.</p>
      {kits.map((kit) => (
        <section key={kit} aria-label={kit}>
          <h2>{kit}</h2>
          <ul>
            {(Object.keys(LAB_SCENES) as LabSceneName[]).filter((k) => LAB_SCENES[k].kit === kit).map((k) => {
              const Icon = SCENE_ICON[k] ?? KIT_ICON[kit]
              return (
                <li key={k}>
                  <a href={LAB_SCENES[k].href}>
                    <Icon size={18} strokeWidth={1.5} aria-hidden="true" />
                    <span><strong>{LAB_SCENES[k].label}</strong><small>{LAB_SCENES[k].blurb}</small></span>
                  </a>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </main>
  )
}
