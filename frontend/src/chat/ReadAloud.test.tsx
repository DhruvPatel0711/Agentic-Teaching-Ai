import { spokenText } from './spoken'

test('spoken text drops code, formulas, citations and markdown marks', () => {
  const md = 'The **cache** speeds reads [1]. Use $x^2$ here.\n\n```py\nprint(1)\n```\n- see [docs](http://a.b)'
  expect(spokenText(md)).toBe('The cache speeds reads . Use (formula) here. (code omitted) see docs')
})
