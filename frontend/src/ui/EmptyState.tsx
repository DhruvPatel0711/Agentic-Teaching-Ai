import type { ReactNode } from 'react'
import { Drawer, Riffle, Settle } from '@lucasmarkes/hairline/react'

// Hairline figures: isometric line drawings, like the tutor's scenes, that answer the pointer.
const FIGURES = { boards: Settle, library: Drawer, review: Riffle }

/** An empty page: a figure of what will be here, one line saying what fills it, and the action that does. */
export function EmptyState({ figure, title, children, action }: { figure: keyof typeof FIGURES; title: string; children: ReactNode; action?: ReactNode }) {
  const Figure = FIGURES[figure]
  return (
    <section className="empty-state" role="status">
      <Figure className="empty-figure" intensity={0.5} label={`${title} (a drawing)`} />
      <h2>{title}</h2>
      <p className="hint">{children}</p>
      {action}
    </section>
  )
}
