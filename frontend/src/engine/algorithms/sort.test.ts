import { ALGORITHMS, PSEUDOCODE, randomValues, trace } from './sort'

const sorted = (v: readonly number[]) => [...v].sort((a, b) => a - b)

describe.each(ALGORITHMS)('%s sort', (algorithm) => {
  test('sorts 20 seeded random lists exactly like a reference sort, and ends with everything final', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const values = randomValues(seed, 2 + (seed % 9))
      const steps = trace(algorithm, values)
      const last = steps.at(-1)!
      expect(last.array).toEqual(sorted(values))
      expect(last.done).toHaveLength(values.length)
    }
  })

  test('is deterministic, and the first step is the untouched input', () => {
    const values = randomValues(7, 8)
    expect(trace(algorithm, values)).toEqual(trace(algorithm, values))
    expect(trace(algorithm, values)[0].array).toEqual(values)
  })

  test('handles sorted, reversed, duplicate and tiny lists', () => {
    for (const v of [[1, 2, 3, 4], [4, 3, 2, 1], [3, 3, 1, 3], [2, 1], [5]]) {
      expect(trace(algorithm, v).at(-1)!.array).toEqual(sorted(v))
    }
  })

  test('every step points at lines that exist and positions inside the list', () => {
    const values = randomValues(3, 7)
    for (const s of trace(algorithm, values)) {
      expect(s.line).toBeGreaterThanOrEqual(0)
      expect(s.line).toBeLessThan(PSEUDOCODE[algorithm].length)
      for (const p of [...(s.compare ?? []), ...(s.moved ?? []), ...s.done]) expect(p).toBeLessThan(values.length)
      expect(s.array).toHaveLength(values.length)
    }
  })

  test('counters only go up, and a step that changes the array is marked as moved', () => {
    const steps = trace(algorithm, randomValues(11, 8))
    steps.slice(1).forEach((s, i) => {
      expect(s.comparisons).toBeGreaterThanOrEqual(steps[i].comparisons)
      expect(s.moves).toBeGreaterThanOrEqual(steps[i].moves)
      if (s.array.some((v, k) => v !== steps[i].array[k])) expect(s.moved).toBeDefined()
    })
  })
})

test('bubble sort on a reversed list of 5 needs the textbook 10 swaps', () => {
  expect(trace('bubble', [5, 4, 3, 2, 1]).at(-1)!.moves).toBe(10)
})

test('insertion sort does no work on a list that is already sorted, apart from comparing', () => {
  const last = trace('insertion', [1, 2, 3, 4, 5]).at(-1)!
  expect(last.comparisons).toBe(4)
})

test('merge sort compares far less than bubble sort on 16 reversed values', () => {
  const v = Array.from({ length: 16 }, (_, i) => 16 - i)
  expect(trace('merge', v).at(-1)!.comparisons).toBeLessThan(trace('bubble', v).at(-1)!.comparisons / 2)
})

test('a comparison knows whether the next step moves something', () => {
  const steps = trace('bubble', [2, 1, 3])
  const first = steps.find((s) => s.compare)!
  expect(first.willMove).toBe(true) // 2 > 1: swap
  expect(steps.filter((s) => s.compare).some((s) => s.willMove === false)).toBe(true)
})

test('random lists are reproducible', () => {
  expect(randomValues(5, 6)).toEqual(randomValues(5, 6))
  expect(randomValues(5, 6)).not.toEqual(randomValues(6, 6))
})
