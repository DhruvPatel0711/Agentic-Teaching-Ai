import { formatValue, rate, UNAVAILABLE } from './format'

test('numbers are formatted by kind', () => {
  expect(formatValue(3.6, 'integer')).toBe('4')
  expect(formatValue(1.234, 'decimal')).toBe('1.2')
  expect(formatValue(1.234, 'decimal', 3)).toBe('1.234')
  expect(formatValue(0.456, 'percent')).toBe('46%')
  expect(formatValue(2.345, 'seconds')).toBe('2.3 s')
  expect(formatValue(true)).toBe('on')
})

test('an unavailable value is a dash, never zero', () => {
  for (const f of ['integer', 'decimal', 'percent', 'seconds'] as const) {
    expect(formatValue(null, f)).toBe(UNAVAILABLE)
  }
  expect(formatValue(0, 'integer')).toBe('0') // a real zero is still shown
})

const bands = [
  { upTo: 0.7, category: 'success', label: 'Healthy' },
  { upTo: 0.95, category: 'warning' },
  { upTo: 1, category: 'critical' },
] as const

test('thresholds are inclusive at the top of each band', () => {
  expect(rate(0, bands)).toEqual({ category: 'success', label: 'Healthy' })
  expect(rate(0.7, bands)?.category).toBe('success') // exactly on the boundary
  expect(rate(0.71, bands)).toEqual({ category: 'warning', label: 'Warning' }) // default word
  expect(rate(0.95, bands)?.category).toBe('warning')
  expect(rate(1, bands)?.category).toBe('critical')
  expect(rate(7, bands)?.category).toBe('critical') // above the last band: the last one
})

test('an unavailable value is neutral, not fine; no thresholds means no rating', () => {
  expect(rate(null, bands)).toEqual({ category: 'neutral', label: 'Unavailable' })
  expect(rate(0.5, undefined)).toBeNull()
  expect(rate(0.5, [])).toBeNull()
})
