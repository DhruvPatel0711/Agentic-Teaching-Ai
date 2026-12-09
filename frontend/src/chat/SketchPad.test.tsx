import { describeMarks, type Stroke } from './SketchPad'

const s = (tool: Stroke['tool']): Stroke => ({ tool, color: '#000', points: [[0, 0], [5, 5]] })

test('the marks are said in words for the model', () => {
  expect(describeMarks([])).toBe('')
  expect(describeMarks([s('circle')])).toBe('1 circle')
  expect(describeMarks([s('arrow'), s('circle'), s('circle'), s('pen')])).toBe('2 circles, 1 arrow and 1 line')
})
