import type { LucideIcon } from 'lucide-react'
import type { CSSProperties, KeyboardEvent } from 'react'

export type SegmentOption<T extends string> = { id: T; label: string; icon?: LucideIcon; disabled?: boolean; className?: string }

/** One switch for the whole app: equal segments and an indicator that slides to the chosen one. Arrow keys move. */
export function Segmented<T extends string>({ label, options, value, onChange }: { label: string; options: SegmentOption<T>[]; value: T; onChange: (id: T) => void }) {
  const i = Math.max(0, options.findIndex((o) => o.id === value))
  const move = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    e.preventDefault()
    for (let j = 1; j <= options.length; j++) {
      const o = options[(i + step * j + options.length) % options.length]
      if (!o.disabled) {
        onChange(o.id)
        ;(e.currentTarget.querySelector(`[data-id="${o.id}"]`) as HTMLElement | null)?.focus()
        return
      }
    }
  }
  return (
    <div className="view-switch" role="radiogroup" aria-label={label} onKeyDown={move} style={{ '--n': options.length, '--i': i } as CSSProperties}>
      <span className="view-switch-thumb" aria-hidden="true" />
      {options.map(({ id, label: text, icon: Icon, disabled, className }) => (
        <button key={id} type="button" role="radio" data-id={id} className={className} aria-checked={id === value} aria-label={text} title={text} tabIndex={id === value ? 0 : -1} disabled={disabled} onClick={() => id !== value && onChange(id)}>
          {Icon && <Icon size={14} aria-hidden="true" />} <span className="seg-text">{text}</span>
        </button>
      ))}
    </div>
  )
}
