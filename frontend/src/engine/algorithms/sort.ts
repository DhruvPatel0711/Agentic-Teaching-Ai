// Sorting algorithms as step traces. The algorithm really runs on a copy of the array and each
// action it takes is recorded, so what the learner watches is never a faked animation. Every
// step knows the whole array, which bars are being looked at, which are final, and which
// line of the pseudocode is running; stepping back is just showing an earlier step.

export type Algorithm = 'bubble' | 'selection' | 'insertion' | 'merge' | 'quick' | 'heap'
export const ALGORITHMS: readonly Algorithm[] = ['bubble', 'selection', 'insertion', 'merge', 'quick', 'heap']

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
  /** The recursive calls that are open right now, outermost first (merge and quick sort). */
  stack: readonly string[]
  /** The value being used as the pivot, as a position (quick sort). */
  pivot?: number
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
  quick: [
    'quickSort(lo, hi):',
    '  if lo >= hi: return',
    '  pivot = a[hi]; i = lo',
    '  for j from lo to hi - 1: if a[j] < pivot: swap a[i], a[j]; i++',
    '  swap a[i] and a[hi]   (the pivot is now final)',
    '  quickSort(lo, i - 1); quickSort(i + 1, hi)',
  ],
  heap: [
    'build a max-heap from the list',
    'for end from n - 1 down to 1:',
    '  swap a[0] and a[end]   (the largest goes last)',
    '  sift a[0] down within a[0 .. end - 1]:',
    '    swap with the larger child while it is bigger',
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
  quick: 'Quick sort',
  heap: 'Heap sort',
}

class Recorder {
  readonly steps: Step[] = []
  comparisons = 0
  moves = 0
  readonly stack: string[] = []
  readonly a: number[]
  constructor(a: number[]) {
    this.a = a
  }

  add(s: Omit<Step, 'array' | 'comparisons' | 'moves' | 'stack'>): void {
    this.steps.push({ ...s, array: [...this.a], stack: [...this.stack], comparisons: this.comparisons, moves: this.moves })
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
    r.stack.push(`mergeSort(${lo}, ${hi})`)
    if (lo >= hi) {
      r.add({ done: [], range: [lo, hi], line: 1, note: `Position ${lo} alone is already sorted.` })
      r.stack.pop()
      return
    }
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
    r.stack.pop()
  }
  sort(0, n - 1, true)
  r.add({ done: range(n), line: 0, note: 'Every part is merged: sorted.' })
}

function quick(r: Recorder): void {
  const a = r.a
  const n = a.length
  const final = new Set<number>()
  const done = () => [...final].sort((x, y) => x - y)
  r.add({ done: [], line: 0, note: 'Start: pick a pivot, put smaller values before it and bigger after it, then repeat on both sides.' })
  const sort = (lo: number, hi: number) => {
    r.stack.push(`quickSort(${lo}, ${hi})`)
    if (lo >= hi) {
      if (lo === hi) final.add(lo)
      r.add({ done: done(), line: 1, note: lo === hi ? `Position ${lo} alone is in its final place.` : 'Nothing to sort here.' })
      r.stack.pop()
      return
    }
    const pivot = a[hi]
    let i = lo
    r.add({ done: done(), pivot: hi, range: [lo, hi], line: 2, note: `Use ${pivot} (position ${hi}) as the pivot.` })
    for (let j = lo; j < hi; j++) {
      r.comparisons++
      r.add({ compare: [j, hi], done: done(), pivot: hi, range: [lo, hi], line: 3, note: `Is ${a[j]} smaller than the pivot ${pivot}?` })
      if (a[j] < pivot) {
        if (i !== j) {
          ;[a[i], a[j]] = [a[j], a[i]]
          r.moves++
          r.add({ moved: [i, j], done: done(), pivot: hi, range: [lo, hi], line: 3, note: `Yes: swap it to position ${i}, on the small side.` })
        }
        i++
      }
    }
    if (i !== hi) {
      ;[a[i], a[hi]] = [a[hi], a[i]]
      r.moves++
    }
    final.add(i)
    r.add({ moved: i !== hi ? [i, hi] : [], done: done(), range: [lo, hi], line: 4, note: `Put the pivot ${pivot} at position ${i}: it is now in its final place.` })
    sort(lo, i - 1)
    sort(i + 1, hi)
    r.stack.pop()
  }
  sort(0, n - 1)
  r.add({ done: range(n), line: 0, note: 'Every value is in its final place: sorted.' })
}

function heap(r: Recorder): void {
  const a = r.a
  const n = a.length
  const after = (end: number) => range(n).filter((k) => k >= end)
  r.add({ done: [], line: 0, note: 'Start: arrange the list as a max-heap, where every parent is at least as big as its children.' })
  const sift = (root: number, end: number) => {
    let at = root
    for (;;) {
      const left = 2 * at + 1
      const right = left + 1
      let big = at
      if (left < end) {
        r.comparisons++
        r.add({ compare: [big, left], done: after(end), line: 4, note: `Is the child ${a[left]} bigger than ${a[big]}?` })
        if (a[left] > a[big]) big = left
      }
      if (right < end) {
        r.comparisons++
        r.add({ compare: [big, right], done: after(end), line: 4, note: `Is the child ${a[right]} bigger than ${a[big]}?` })
        if (a[right] > a[big]) big = right
      }
      if (big === at) return
      ;[a[at], a[big]] = [a[big], a[at]]
      r.moves++
      r.add({ moved: [at, big], done: after(end), line: 4, note: `Swap the parent down with its bigger child ${a[at]}.` })
      at = big
    }
  }
  for (let i = Math.floor(n / 2) - 1; i >= 0; i--) sift(i, n)
  r.add({ done: [], line: 0, note: `The heap is built: the largest value, ${a[0]}, is at position 0.` })
  for (let end = n - 1; end >= 1; end--) {
    ;[a[0], a[end]] = [a[end], a[0]]
    r.moves++
    r.add({ moved: [0, end], done: after(end), line: 2, note: `Swap the largest (${a[end]}) to position ${end}: it is final.` })
    sift(0, end)
  }
  r.add({ done: range(n), line: 1, note: 'Every value has been taken off the heap in order: sorted.' })
}

const RUN: Record<Algorithm, (r: Recorder) => void> = { bubble, selection, insertion, merge, quick, heap }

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

export interface CallNode {
  path: string
  label: string
  depth: number
}

/** The recursion tree built so far: every call seen up to this step, in the order it was first made. */
export function recursionTree(steps: readonly Step[], upTo: number): { nodes: CallNode[]; active: string } {
  const seen = new Set<string>()
  const nodes: CallNode[] = []
  for (let i = 0; i <= Math.min(upTo, steps.length - 1); i++) {
    const stack = steps[i].stack
    if (stack.length === 0) continue
    const path = stack.join(' > ')
    if (!seen.has(path)) {
      seen.add(path)
      nodes.push({ path, label: stack[stack.length - 1], depth: stack.length - 1 })
    }
  }
  const now = steps[Math.min(upTo, steps.length - 1)]?.stack ?? []
  return { nodes, active: now.join(' > ') }
}

export const WORK_SIZES: readonly number[] = [4, 8, 12, 16, 24, 32]
let cached: Record<Algorithm, number[]> | null = null

/** Comparisons + moves each algorithm needs for lists of growing size (average of 5 seeded lists). */
export function workByAlgorithm(): Record<Algorithm, number[]> {
  if (cached) return cached
  const out = {} as Record<Algorithm, number[]>
  for (const algorithm of ALGORITHMS) {
    out[algorithm] = WORK_SIZES.map((n) => {
      let total = 0
      for (let seed = 1; seed <= 5; seed++) {
        const last = trace(algorithm, randomValues(seed * 101 + n, n)).at(-1)!
        total += last.comparisons + last.moves
      }
      return Math.round(total / 5)
    })
  }
  cached = out
  return out
}
