import type { LucideIcon } from 'lucide-react'

/** A small icon-only button. The label is its accessible name and its tooltip. */
export function IconButton({
  icon: Icon,
  label,
  onClick,
  pressed,
  disabled,
  tone,
}: {
  icon: LucideIcon
  label: string
  onClick: () => void
  pressed?: boolean
  disabled?: boolean
  tone?: 'accent' | 'danger'
}) {
  return (
    <button type="button" className={`icon-btn${tone ? ` ${tone}` : ''}`} aria-label={label} title={label} aria-pressed={pressed} disabled={disabled} onClick={onClick}>
      <Icon size={16} aria-hidden="true" />
    </button>
  )
}
