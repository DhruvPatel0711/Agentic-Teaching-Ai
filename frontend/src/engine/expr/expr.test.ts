import { dependencies, evaluate, ExprError, parse, type Value } from './expr'

const run = (src: string, vars: Record<string, Value> = {}) =>
  evaluate(parse(src), (n) => vars[n])

test('arithmetic follows normal precedence', () => {
  expect(run('1 + 2 * 3')).toBe(7)
  expect(run('(1 + 2) * 3')).toBe(9)
  expect(run('2 ^ 3 ^ 2')).toBe(512) // right-associative
  expect(run('-2 ^ 2')).toBe(-4) // as in maths
  expect(run('10 % 4 - 1')).toBe(1)
  expect(run('1e3 + .5')).toBe(1000.5)
})

test('comparisons, logic and the conditional', () => {
  expect(run('3 > 2 && 1 <= 1')).toBe(true)
  expect(run('!(1 == 2) || false')).toBe(true)
  expect(run('x > 10 ? x * 2 : 0', { x: 11 })).toBe(22)
  expect(run('x > 10 ? x * 2 : 0', { x: 3 })).toBe(0)
})

test('functions', () => {
  expect(run('max(2, min(9, 5))')).toBe(5)
  expect(run('clamp(15, 0, 10)')).toBe(10)
  expect(run('round(2.6) + floor(2.6) + ceil(2.1) + abs(-1) + sqrt(9)')).toBe(3 + 2 + 3 + 1 + 3)
})

test('unavailable values spread as null and never become 0', () => {
  expect(run('a / b', { a: 1, b: 0 })).toBeNull()
  expect(run('a + 1', {})).toBeNull() // unknown variable
  expect(run('a + 1', { a: null })).toBeNull()
  expect(run('sqrt(a)', { a: -1 })).toBeNull()
  expect(run('1 + true')).toBeNull() // wrong type
  expect(run('1 ? 2 : 3')).toBeNull() // condition must be boolean
})

test('reports what a formula reads', () => {
  expect([...dependencies(parse('a + max(b, c) * (d > 1 ? e : f)'))].sort()).toEqual([
    'a', 'b', 'c', 'd', 'e', 'f',
  ]) // prettier-ignore
  expect([...dependencies(parse('queue.length / capacity'))]).toEqual(['queue.length', 'capacity'])
})

test('syntax errors say where', () => {
  const at = (src: string) => {
    try {
      parse(src)
    } catch (e) {
      if (e instanceof ExprError) return e.position
    }
    return -1
  }
  expect(at('1 +')).toBe(3)
  expect(at('1 + * 2')).toBe(4)
  expect(at('foo(1)')).toBe(0) // unknown function
  expect(at('max(1)')).toBe(0) // wrong argument count
  expect(at('1 $ 2')).toBe(2)
  expect(at('(1 + 2')).toBe(6)
  expect(at('')).toBe(0)
  expect(() => parse('eval("x")')).toThrow(ExprError) // no way to run code
  expect(() => parse('a.b.c + 1')).not.toThrow()
})
