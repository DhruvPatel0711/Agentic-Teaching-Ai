import { compileCurve, fillTemplate, sampleCurve, tableRows } from './curve'

const get = (vars: Record<string, number>) => (n: string) => vars[n]
const view = { xMin: -5, xMax: 5, yMin: -5, yMax: 5 }

test('a curve is evaluated at x with live variables and constants', () => {
  const c = compileCurve('a*x^2 + b*x + c')
  expect(c.at(2, get({ a: 1, b: -3, c: 2 }))).toBe(0)
  expect(compileCurve('sin(pi/2)').at(0, get({}))).toBeCloseTo(1)
  expect(compileCurve('ln(x)').at(-1, get({}))).toBeNull() // not a real number: unavailable, not 0
  expect(compileCurve('1/x').at(0, get({}))).toBeNull()
})

test('a parabola is one unbroken line across the view', () => {
  const parts = sampleCurve(compileCurve('x^2'), get({}), view)
  expect(parts).toHaveLength(1)
  expect(parts[0]).toHaveLength(401)
})

test('1/x is split at the asymptote and tan at each of its breaks', () => {
  const inv = sampleCurve(compileCurve('1/x'), get({}), view, 400)
  expect(inv).toHaveLength(2)
  expect(inv[0].every(([x]) => x < 0)).toBe(true)
  const tan = sampleCurve(compileCurve('tan(x)'), get({}), { xMin: -4, xMax: 4, yMin: -5, yMax: 5 })
  expect(tan.length).toBeGreaterThanOrEqual(3) // pi/2 and 3pi/2 each cut the line
})

test('undefined stretches are left out, not drawn as zero', () => {
  const parts = sampleCurve(compileCurve('sqrt(x)'), get({}), view)
  expect(parts).toHaveLength(1)
  expect(parts[0][0][0]).toBeGreaterThanOrEqual(0)
})

test('table rows show null where the curve is undefined', () => {
  expect(tableRows(compileCurve('1/x'), get({}), [-1, 0, 2])).toEqual([
    { x: -1, y: -1 }, { x: 0, y: null }, { x: 2, y: 0.5 },
  ])
})

test('templates fold signs, drop a coefficient of 1 and show ? for unavailable values', () => {
  const t = 'y = {a}x^2 + {b}x + {c}'
  expect(fillTemplate(t, get({ a: 2, b: -3, c: 5 }))).toBe('y = 2x^2 - 3x + 5')
  expect(fillTemplate(t, get({ a: 1, b: 1, c: -1 }))).toBe('y = x^2 + x - 1')
  expect(fillTemplate(t, get({ a: -1, b: 0, c: 0.5 }))).toBe('y = -x^2 + 0x + 0.5')
  expect(fillTemplate('x = {r}', get({}))).toBe('x = ?')
})
