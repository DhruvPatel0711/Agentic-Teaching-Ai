import { Binary, GitFork, LineChart, Network, type LucideIcon } from 'lucide-react'
import { HomePreview } from './HomePreview'

const STARTERS: { icon: LucideIcon; title: string; hint: string; kit: string; prompt: string }[] = [
  { icon: Network, title: 'How a DNS lookup works', hint: 'A narrated diagram, one step at a time', kit: 'Systems', prompt: 'Show me how a DNS lookup works.' },
  { icon: LineChart, title: 'Quadratic functions', hint: 'Inputs, a live equation and a table', kit: 'Mathematics', prompt: 'Let me play with quadratic functions on a graph.' },
  { icon: Binary, title: 'Merge sort', hint: 'Step through it and predict each move', kit: 'Algorithms', prompt: 'Show me how merge sort works step by step.' },
  { icon: GitFork, title: "Dijkstra's shortest path", hint: 'See why it picks each place next', kit: 'Algorithms', prompt: "Show me how Dijkstra's shortest path algorithm works." },
]

/** The home screen: a question, four things to try, and one working graph. */
export function Starters({ onPick, disabled }: { onPick: (prompt: string) => void; disabled?: boolean }) {
  return (
    <section className="starters" aria-label="Things to try">
      <div className="starters-text">
        <h1>What would you like to understand?</h1>
        <p className="lede">Ask anything. The tutor can draw it, run it and let you step through it.</p>
        <ul className="rows" onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); e.currentTarget.style.setProperty('--spot-x', `${e.clientX - r.left}px`); e.currentTarget.style.setProperty('--spot-y', `${e.clientY - r.top}px`) }}>
          {STARTERS.map(({ icon: Icon, title, hint, kit, prompt }) => (
            <li key={title}>
              <button type="button" disabled={disabled} onClick={() => onPick(prompt)}>
                <Icon size={18} strokeWidth={1.5} aria-hidden="true" />
                <span className="row-text"><span className="row-title">{title}</span><span className="row-hint">{hint}</span></span>
                <span className="row-kit">{kit}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <HomePreview />
    </section>
  )
}
