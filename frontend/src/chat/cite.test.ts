import { linkCitations } from './cite'

test('links only citations that match a source', () => {
  expect(linkCitations('A [1] and B [2][3] but [9].', 3)).toBe(
    'A [1](#cite-1) and B [2](#cite-2)[3](#cite-3) but [9].',
  )
})

test('does nothing without sources, inside code, or on existing links', () => {
  expect(linkCitations('see [1]', 0)).toBe('see [1]')
  expect(linkCitations('`a[1]` and [1](http://x)', 2)).toBe('`a[1]` and [1](http://x)')
})

test('accepts full-width citation brackets', () => {
  expect(linkCitations('a【1】 b【2†source】', 2)).toBe('a[1](#cite-1) b[2](#cite-2)')
})
