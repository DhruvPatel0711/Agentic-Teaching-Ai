// How values are shown to the learner. Two rules matter:
//   1. A value that is not available is shown as "—", never as 0.
//   2. Meaning is never colour alone: every category has a word and a symbol.
import type { Value } from '../expr/expr'
import type { Category, Threshold } from '../schema/types.generated'

export type NumberFormat = 'integer' | 'decimal' | 'percent' | 'seconds' | 'money'

export const UNAVAILABLE = '—'

export function formatValue(value: Value, format: NumberFormat = 'decimal', precision?: number, currency?: string): string {
  if (value === null) return UNAVAILABLE
  if (typeof value === 'boolean') return value ? 'on' : 'off'
  // thousands grouped, so 1161695 reads as 1,161,695 (or 11,61,695 with the rupee)
  const grouped = (digits: number) => value.toLocaleString(currency === '₹' ? 'en-IN' : 'en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
  switch (format) {
    case 'integer':
      return grouped(0)
    case 'percent':
      return `${(value * 100).toFixed(precision ?? 0)}%`
    case 'seconds':
      return `${value.toFixed(precision ?? 1)} s`
    case 'money':
      return `${value < 0 ? '-' : ''}${currency ?? ''}${grouped(precision ?? 0).replace('-', '')}`
    default:
      return grouped(precision ?? 1)
  }
}

export interface Rating {
  category: Category
  label: string
}

export const CATEGORY_WORD: Record<Category, string> = {
  success: 'OK',
  information: 'Info',
  warning: 'Warning',
  critical: 'Critical',
  neutral: 'Unknown',
}

export const CATEGORY_SYMBOL: Record<Category, string> = {
  success: '✓',
  information: 'i',
  warning: '!',
  critical: '✕',
  neutral: '–',
}

/**
 * Which threshold a value falls in. A threshold applies while value <= upTo (inclusive), so
 * 0.7 with an upTo of 0.7 is still in the first band. Above the last threshold, the last one
 * applies. An unavailable value is neutral, never "fine".
 */
export function rate(value: Value, thresholds: readonly Threshold[] | undefined): Rating | null {
  if (!thresholds || thresholds.length === 0) return null
  if (typeof value !== 'number') return { category: 'neutral', label: 'Unavailable' }
  const band = thresholds.find((t) => value <= t.upTo) ?? thresholds[thresholds.length - 1]
  return { category: band.category, label: band.label ?? CATEGORY_WORD[band.category] }
}
