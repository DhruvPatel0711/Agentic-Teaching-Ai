import { stepSeconds } from './playback'

test('a step stays up for its own time, or long enough to read', () => {
  expect(stepSeconds('word '.repeat(52), undefined)).toBeCloseTo(20, 0) // about 2.6 words a second
  expect(stepSeconds('Short.', undefined)).toBe(4) // never a flash
  expect(stepSeconds('Whatever it says', 9)).toBe(9)
})
