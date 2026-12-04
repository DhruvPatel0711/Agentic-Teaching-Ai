import { normalizeMath } from './math'

test('converts \\( \\) and \\[ \\] to dollar delimiters', () => {
  expect(normalizeMath('area \\(\\pi r^2\\) here')).toBe('area $\\pi r^2$ here')
  expect(normalizeMath('\\[x=1\\]')).toContain('$$\nx=1\n$$')
})

test('leaves code untouched', () => {
  const code = 'use `\\(a\\)` and\n```\n\\(b\\)\n```'
  expect(normalizeMath(code)).toBe(code)
})
