import type { ActivityStep } from './socket'

const LABEL: Record<string, string> = {
  tutor: 'Aurora',
  researcher: 'Researcher',
  assessor: 'Assessor',
}

// What the agents did for this reply. Collapsed by default so it never gets in the way.
export function Activity({ steps }: { steps: ActivityStep[] }) {
  return (
    <details className="activity">
      <summary>
        Thought in {steps.length} step{steps.length === 1 ? '' : 's'}
      </summary>
      <ol>
        {steps.map((s, i) => (
          <li key={i}>
            <span className="agent">{LABEL[s.agent] ?? s.agent}:</span> {s.text}
          </li>
        ))}
      </ol>
    </details>
  )
}
