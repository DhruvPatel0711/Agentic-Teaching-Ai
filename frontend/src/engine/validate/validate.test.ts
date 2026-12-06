import poc from '../../fixtures/scenes/queueing-poc.json'
import { validateScene, type IssueCode } from './validate'

const clone = () => structuredClone(poc) as Record<string, any> // eslint-disable-line

function codes(scene: unknown): IssueCode[] {
  return validateScene(scene).issues.filter((i) => i.severity === 'error').map((i) => i.code)
}

test('the queueing fixture is a valid scene with no warnings', () => {
  const r = validateScene(poc)
  expect(r.issues).toEqual([])
  expect(r.ok).toBe(true)
})

test('accepts the scene as a JSON string, and rejects broken JSON', () => {
  expect(validateScene(JSON.stringify(poc)).ok).toBe(true)
  expect(codes('{ nope')).toEqual(['JSON_PARSE'])
})

test('rejects another major version of the format', () => {
  const s = clone()
  s.schemaVersion = '2.0.0'
  expect(codes(s)).toEqual(['UNSUPPORTED_VERSION'])
})

test('structure errors say where and how to fix', () => {
  const s = clone()
  s.elements[0].colour = 'red' // unknown field
  s.elements[2].variant = 'cube' // not allowed
  delete s.metadata.title
  const { issues } = validateScene(s)
  const text = issues.map((i) => `${i.path} | ${i.message} | ${i.suggestion}`).join('\n')
  expect(text).toMatch(/elements\[0\].*unknown field "colour"/)
  expect(text).toMatch(/Use one of: block, cylinder, machine/)
  expect(text).toMatch(/metadata.*Add the field "title"/)
  expect(issues.every((i) => i.code === 'SCHEMA')).toBe(true)
})

test('duplicate ids and unknown references are reported by name', () => {
  const s = clone()
  s.elements[1].id = 'server' // duplicate of elements[2]
  s.relations[2].target = 'nowhere'
  s.overlays.metricCards[0].variableRef = 'ghost'
  const { issues } = validateScene(s)
  const bad = (code: string, id: string) => issues.some((i) => i.code === code && i.targetId === id)
  expect(bad('DUPLICATE_ID', 'server')).toBe(true)
  expect(bad('UNKNOWN_TARGET', 'nowhere')).toBe(true)
  expect(bad('UNKNOWN_VARIABLE', 'ghost')).toBe(true)
})

test('formulas: syntax errors, unknown variables, and loops', () => {
  const s = clone()
  s.variables.find((v: any) => v.id === 'load').expression = 'arrivalRate /'
  s.variables.find((v: any) => v.id === 'occupancy').expression = 'nothing + 1'
  expect(codes(s).sort()).toEqual(['EXPR_SYNTAX', 'UNKNOWN_VARIABLE'])

  const loop = clone()
  loop.variables.find((v: any) => v.id === 'load').expression = 'dropShare + 1'
  loop.variables.find((v: any) => v.id === 'dropShare').expression = 'load * 2'
  const issue = validateScene(loop).issues.find((i) => i.code === 'EXPR_CYCLE')
  expect(issue?.message).toMatch(/load.*dropShare.*load|dropShare.*load.*dropShare/)
})

test('formulas cannot run code', () => {
  const s = clone()
  s.variables.find((v: any) => v.id === 'load').expression = 'constructor.constructor("x")()'
  expect(codes(s)).toContain('EXPR_SYNTAX')
})

test('controls may only change inputs, with sensible kinds', () => {
  const s = clone()
  s.overlays.controls.find((c: any) => c.id === 'kArrival').variableRef = 'queueLength' // an output
  s.overlays.controls.find((c: any) => c.id === 'kCapacity').kind = 'toggle' // not boolean
  s.overlays.controls.find((c: any) => c.id === 'kStart').action = undefined
  expect(codes(s).sort()).toEqual(['BAD_CONTROL', 'BAD_CONTROL', 'NOT_WRITABLE'])
})

test('the simulation must bind every parameter and output to the right kind of variable', () => {
  const s = clone()
  delete s.simulation.params.capacity
  s.simulation.outputs.served = 'arrivalRate' // an input, not an output
  const found = codes(s)
  expect(found).toContain('MISSING_SIM_BINDING')
  expect(found).toContain('BAD_SIM_BINDING')
})

test('scenarios must stay inside each variable\'s range and type', () => {
  const s = clone()
  s.scenarios[0].values.arrivalRate = 99
  s.scenarios[1].values.queueLength = 3 // an output
  expect(codes(s)).toEqual(['BAD_SCENARIO', 'BAD_SCENARIO'])
})

test('ranges and thresholds are checked', () => {
  const s = clone()
  s.variables[0].initialValue = 50 // arrivalRate max is 5
  s.overlays.gauges[0].min = 2
  s.overlays.statuses[0].thresholds[1].upTo = 0.1 // not increasing
  expect(codes(s)).toEqual(['BAD_RANGE', 'BAD_RANGE', 'BAD_RANGE'])
})

test('unused variables are a warning, not an error', () => {
  const s = clone()
  s.variables.push({ id: 'spare', type: 'number', initialValue: 1, role: 'input' })
  const r = validateScene(s)
  expect(r.ok).toBe(true)
  expect(r.issues.map((i) => i.code)).toEqual(['UNUSED_VARIABLE'])
})

test('the broken fixture reports exactly the planned problems (the backend test checks the same file)', async () => {
  const broken = (await import('../../fixtures/scenes/broken-poc.json')).default
  const expected = (await import('../../fixtures/scenes/broken-poc.expected.json')).default
  const issues = validateScene(broken).issues.map((i) => ({ code: i.code, path: i.path }))
  expect(issues).toEqual(expected)
  expect(new Set(expected.map((i) => i.code))).toEqual(new Set(['DUPLICATE_ID', 'UNKNOWN_TARGET', 'EXPR_CYCLE']))
})

import quadratic from '../../fixtures/scenes/quadratic-explorer.json'

test('the quadratic explorer is a valid scene with no warnings', () => {
  const r = validateScene(quadratic)
  expect(r.issues).toEqual([])
})

test('bad math is explained: unknown name, bad syntax, bad range, point off its curve, table of a missing curve, bad placeholder', () => {
  const bad = structuredClone(quadratic) as Record<string, any> // eslint-disable-line
  const plot = bad.overlays.plots[0]
  plot.curves[0].expression = 'a*x^2 + q*x'
  plot.curves.push({ id: 'g', label: 'g', expression: '2x' })
  plot.xMin = 10
  plot.points[0].curve = 'nope'
  bad.overlays.tables[0].curve = 'ghost'
  bad.overlays.equations[0].template = 'y = {zz}x'
  const codes = validateScene(bad).issues.map((i) => `${i.code} ${i.path}`)
  expect(codes).toEqual(expect.arrayContaining([
    expect.stringMatching(/^UNKNOWN_VARIABLE overlays.plots\[0\].curves\[0\]/),
    expect.stringMatching(/^EXPR_SYNTAX overlays.plots\[0\].curves\[1\]/),
    expect.stringMatching(/^BAD_RANGE overlays.plots\[0\]/),
    expect.stringMatching(/^UNKNOWN_TARGET overlays.plots\[0\].points\[0\].curve/),
    expect.stringMatching(/^UNKNOWN_TARGET overlays.tables\[0\].curve/),
    expect.stringMatching(/^UNKNOWN_VARIABLE overlays.equations\[0\].template/),
  ]))
})
