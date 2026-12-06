import { Binary, GitFork, LineChart, Network, type LucideIcon } from 'lucide-react'

const STARTERS: { icon: LucideIcon; title: string; hint: string; prompt: string }[] = [
  { icon: Network, title: 'See how DNS works', hint: 'A narrated, step-by-step diagram', prompt: 'Show me how a DNS lookup works.' },
  { icon: LineChart, title: 'Play with a parabola', hint: 'Sliders, a live equation and a table', prompt: 'Let me play with quadratic functions on a graph.' },
  { icon: Binary, title: 'Watch merge sort', hint: 'Step through it, predict each move', prompt: 'Show me how merge sort works step by step.' },
  { icon: GitFork, title: 'Find the shortest path', hint: "Dijkstra's algorithm, one step at a time", prompt: "Show me how Dijkstra's shortest path algorithm works." },
]

/** What to try first. Each card sends a question that makes the tutor draw something. */
export function Starters({ onPick, disabled }: { onPick: (prompt: string) => void; disabled?: boolean }) {
  return (
    <section className="starters" aria-label="Things to try">
      <h1>What would you like to understand?</h1>
      <p className="hint">Ask anything, or start with one of these. Pictures and steps are drawn for you.</p>
      <ul>
        {STARTERS.map(({ icon: Icon, title, hint, prompt }) => (
          <li key={title}>
            <button type="button" disabled={disabled} onClick={() => onPick(prompt)}>
              <Icon size={22} aria-hidden="true" />
              <span><strong>{title}</strong><small>{hint}</small></span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
