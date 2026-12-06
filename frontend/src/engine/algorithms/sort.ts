// Sorting algorithms as step traces. The algorithm really runs on a copy of the array and each
// action it takes is recorded, so what the learner watches is never a faked animation. Every
// step knows the whole array, which bars are being looked at, which are final, and which
// line of the pseudocode is running; stepping back is just showing an earlier step.

export type Algorithm = 'bubble' | 'selection' | 'insertion' | 'merge'
export const ALGORITHMS: readonly Algorithm[] = ['bubble', 'selection', 'insertion', 'merge']

export interface Step {
  array: readonly number[]
  /** Positions being compared right now. */
  compare?: readonly [number, number]
  /** Positions whose values just changed (a swap, a shift or a write). */
  moved?: readonly number[]
  /** Positions that are in their final place. */
  done: readonly number[]
  /** The part being worked on (merge sort), as [from, to] inclusive. */
  range?: readonly [number, number]
  line: number // index into PSEUDOCODE[algorithm]
  note: string // one plain sentence
  comparisons: number
  moves: number
  /** For a comparison: whether the very next step changes the array. For predictions. */
  willMove?: boolean
}

export const PSEUDOCODE: Record<Algorithm, readonly string[]> = {
  bubble: [
    'repeat until nothing was swapped:',
    '  for i from 0 to n - 2:',
    '    if a[i] > a[i + 1]:',
    '      swap a[i] and a[i + 1]',
  ],
  selection: [
    'for i from 0 to n - 2:',
    '  smallest = i',
    '  for j from i + 1 to n - 1:',
    '    if a[j] < a[smallest]: smallest = j',
    '  swap a[i] and a[smallest]',
  ],
  insertion: [
    'for i from 1 to n - 1:',
    '  key = a[i]; j = i - 1',
    '  while j >= 0 and a[j] > key:',
    '    a[j + 1] = a[j]; j = j - 1',
    '  a[j + 1] = key',
  ],
  merge: [
    'mergeSort(lo, hi):',
    '  if lo >= hi: return',
    '  mergeSort(lo, mid); mergeSort(mid + 1, hi)',
    '  while both halves have items:',
    '    take the smaller front item',
    '  copy what is left over',
  ],
}

export const NAMES: Record<Algorithm, string> = {
  bubble: 'Bubble sort',
  selection: 'Selection sort',
  insertion: 'Insertion sort',
  merge: 'Merge sort',
}

class Recorder {
  readonly steps: Step[] = []
  comparisons = 0
  moves = 0
  readonly a: number[]
  constructor(a: number[]) {
    this.a = a
  }

  add(s: Omit<Step, 'array' | 'comparisons' | 'moves'>): void {
    this.steps.push({ ...s, array: [...this.a], comparisons: this.comparisons, moves: this.moves })
  }
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i)

function bubble(r: Recorder): void {
  const a = r.a
  const n = a.length
  let sortedFrom = n // positions >= sortedFrom are final
  let swapped = true
  r.add({ done: [], line: 0, note: 'Start: look at neighbours and swap them if they are in the wrong order.' })
  while (swapped) {
    swapped = false
    for (let i = 0; i < sortedFrom - 1; i++) {
      r.comparisons++
      r.add({ compare: [i, i + 1], done: range(n).filter((k) => k >= sortedFrom), line: 2, note: `Is ${a[i]} bigger than ${a[i + 1]}?` })
      if (a[i] > a[i + 1]) {
        ;[a[i], a[i + 1]] = [a[i + 1], a[i]]
        swapped = true
        r.moves++
        r.add({ moved: [i, i + 1], done: range(n).filter((k) => k >= sortedFrom), line: 3, note: `Yes: swap them, so ${a[i + 1]} moves right.` })
      }
    }
    sortedFrom--
    r.add({ done: range(n).filter((k) => k >= sortedFrom), line: 0, note: `The largest value of this pass is now in its final place (${a[sortedFrom]}).` })
  }
  r.add({ done: range(n), line: 0, note: 'A pass with no swaps: the list is sorted.' })
}

function selection(r: Recorder): void {
  const a = r.a
  const n = a.length
  r.add({ done: [], line: 0, note: 'Start: find the smallest value and put it first, then repeat for the rest.' })
  for (let i = 0; i < n - 1; i++) {
    let s = i
    r.add({ done: range(i), line: 1, note: `Assume ${a[i]} at position ${i} is the smallest so far.` })
    for (let j = i + 1; j < n; j++) {
      r.comparisons++
      r.add({ compare: [s, j], done: range(i), line: 3, note: `Is ${a[j]} smaller than the smallest so far (${a[s]})?` })
      if (a[j] < a[s]) s = j
    }
    if (s !== i) {
      ;[a[i], a[s]] = [a[s], a[i]]
      r.moves++
      r.add({ moved: [i, s], done: range(i + 1), line: 4, note: `Swap the smallest (${a[i]}) into position ${i}.` })
    } else {
      r.add({ done: range(i + 1), line: 4, note: `${a[i]} is already the smallest: it stays.` })
    }
  }
  r.add({ done: range(n), line: 0, note: 'Every position holds its final value: sorted.' })
}

function insertion(r: Recorder): void {
  const a = r.a
  const n = a.length
  r.add({ done: n > 0 ? [0] : [], line: 0, note: 'Start: the first value alone is a sorted list. Insert the others one by one.' })
  for (let i = 1; i < n; i++) {
    const key = a[i]
    let j = i - 1
    r.add({ done: range(i), range: [0, i], line: 1, note: `Take ${key} and find its place among the sorted values on its left.` })
    while (j >= 0) {
      r.comparisons++
      r.add({ compare: [j, j + 1], done: [], range: [0, i], line: 2, note: `Is ${a[j]} bigger than ${key}?` })
      if (!(a[j] > key)) break
      a[j + 1] = a[j]
      r.moves++
      r.add({ moved: [j + 1], done: [], range: [0, i], line: 3, note: `Yes: shift ${a[j]} one place right.` })
      j--
    }
    a[j + 1] = key
    r.moves++
    r.add({ moved: [j + 1], done: range(i + 1), range: [0, i], line: 4, note: `Put ${key} at position ${j + 1}.` })
  }
  r.add({ done: range(n), line: 0, note: 'Every value has been inserted: sorted.' })
}

function merge(r: Recorder): void {
  const a = r.a
  const n = a.length
  r.add({ done: [], line: 0, note: 'Start: split the list in halves, sort each half, then merge the halves.' })
  const sort = (lo: number, hi: number, top: boolean) => {
    if (lo >= hi) return
    const mid = Math.floor((lo + hi) / 2)
    r.add({ done: [], range: [lo, hi], line: 2, note: `Split positions ${lo} to ${hi} into ${lo}–${mid} and ${mid + 1}–${hi}.` })
    sort(lo, mid, false)
    sort(mid + 1, hi, false)
    const left = a.slice(lo, mid + 1)
    const right = a.slice(mid + 1, hi + 1)
    let i = 0
    let j = 0
    let k = lo
    const finished = () => (top ? range(n).filter((x) => x >= lo && x <= k) : [])
    while (i < left.length && j < right.length) {
      r.comparisons++
      r.add({ compare: [lo + i, mid + 1 + j], done: [], range: [lo, hi], line: 3, note: `Compare the fronts of the two halves: ${left[i]} and ${right[j]}.` })
      a[k] = left[i] <= right[j] ? left[i++] : right[j++]
      r.moves++
      r.add({ moved: [k], done: [], range: [lo, hi], line: 4, note: `Write the smaller one, ${a[k]}, to position ${k}.` })
      k++
    }
    for (; i < left.length; i++, k++) {
      a[k] = left[i]
      r.moves++
      r.add({ moved: [k], done: [], range: [lo, hi], line: 5, note: `Copy the leftover ${a[k]} to position ${k}.` })
    }
    for (; j < right.length; j++, k++) {
      a[k] = right[j]
      r.moves++
      r.add({ moved: [k], done: [], range: [lo, hi], line: 5, note: `Copy the leftover ${a[k]} to position ${k}.` })
    }
    if (top) r.add({ done: finished(), range: [lo, hi], line: 0, note: 'The two halves are merged.' })
  }
  sort(0, n - 1, true)
  r.add({ done: range(n), line: 0, note: 'Every part is merged: sorted.' })
}

const RUN: Record<Algorithm, (r: Recorder) => void> = { bubble, selection, insertion, merge }

/** The whole run of an algorithm on these values, one step per action. */
export function trace(algorithm: Algorithm, values: readonly number[]): Step[] {
  const r = new Recorder([...values])
  RUN[algorithm](r)
  const steps = r.steps
  steps.forEach((s, i) => {
    if (s.compare) s.willMove = steps[i + 1]?.moved !== undefined
  })
  return steps
}

/** A reproducible list of values: the same seed always gives the same list. */
export function randomValues(seed: number, n: number): number[] {
  let t = seed >>> 0
  const next = () => {
    t = (t + 0x6d2b79f5) >>> 0
    let x = Math.imul(t ^ (t >>> 15), t | 1)
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61)
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
  return Array.from({ length: n }, () => 1 + Math.floor(next() * 20))
}

/** Reads "5, 3 8" into values; an error message when the list is not usable. */
export function parseValues(text: string): { values: number[] } | { error: string } {
  const values = text.split(/[\s,]+/).filter(Boolean).map(Number)
  if (values.length < 2 || values.length > 16) return { error: 'Enter between 2 and 16 numbers.' }
  if (values.some((v) => !Number.isInteger(v) || v < 1 || v > 99)) return { error: 'Use whole numbers from 1 to 99, separated by commas.' }
  return { values }
}
