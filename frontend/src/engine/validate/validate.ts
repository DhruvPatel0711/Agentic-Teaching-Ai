// Scene validation. Two passes:
//   1. structure: the JSON Schema (Ajv)          -> code SCHEMA / JSON_PARSE / UNSUPPORTED_VERSION
//   2. meaning: ids, references, formulas, ranges -> the other codes below
// Every issue says where (path), what, and how to fix it, so an AI repair step can act on it.
import Ajv2020 from 'ajv/dist/2020'
import type { ErrorObject } from 'ajv'
import { CONSTANTS, dependencies, ExprError, parse } from '../expr/expr'
import { listsFor } from '../trace/trace'
import schema from '../schema/scene.schema.json'
import type { Scene, Variable } from '../schema/types.generated'

export type IssueCode =
  | 'JSON_PARSE'
  | 'UNSUPPORTED_VERSION'
  | 'SCHEMA'
  | 'DUPLICATE_ID'
  | 'UNKNOWN_VARIABLE'
  | 'UNKNOWN_TARGET'
  | 'EXPR_SYNTAX'
  | 'EXPR_CYCLE'
  | 'ROLE_MISMATCH'
  | 'BAD_RANGE'
  | 'NOT_WRITABLE'
  | 'BAD_CONTROL'
  | 'MISSING_SIM_BINDING'
  | 'BAD_SIM_BINDING'
  | 'BAD_SCENARIO'
  | 'UNUSED_VARIABLE'
  | 'NEVER_SHOWN'

export interface ValidationIssue {
  code: IssueCode
  severity: 'error' | 'warning'
  message: string
  path: string
  targetId?: string
  suggestion?: string
}

export type ValidationResult =
  | { ok: true; scene: Scene; issues: ValidationIssue[] }
  | { ok: false; issues: ValidationIssue[] }

/** What the queue model needs; checked in the "simulation" stage. */
export const QUEUE_PARAMS = ['arrivalRate', 'serviceRate', 'capacity'] as const
export const QUEUE_OUTPUTS = [
  'queueLength', 'inService', 'utilization', 'throughput', 'avgWait', 'arrived', 'served', 'dropped',
] as const // prettier-ignore

export function roleOf(v: Variable): 'input' | 'derived' | 'output' {
  return v.role ?? (v.expression !== undefined ? 'derived' : 'input')
}

const ajv = new Ajv2020({ allErrors: true, discriminator: true, strict: true, strictTypes: false })
const checkSchema = ajv.compile(schema)

const dotted = (pointer: string) =>
  pointer.replace(/\/(\d+)/g, '[$1]').replace(/\//g, '.').replace(/^\./, '') || '(scene)'

function schemaIssue(e: ErrorObject): ValidationIssue {
  const where = dotted(e.instancePath)
  let message = `${where}: ${e.message}`
  let suggestion: string | undefined
  if (e.keyword === 'additionalProperties') {
    const extra = String(e.params.additionalProperty)
    message = `${where}: unknown field "${extra}"`
    suggestion = `Remove "${extra}" or check its spelling.`
  } else if (e.keyword === 'enum') {
    suggestion = `Use one of: ${(e.params.allowedValues as unknown[]).join(', ')}.`
  } else if (e.keyword === 'required') {
    suggestion = `Add the field "${String(e.params.missingProperty)}".`
  }
  return { code: 'SCHEMA', severity: 'error', message, path: where, suggestion }
}

const SORTS = ['bubble', 'selection', 'insertion', 'merge', 'quick', 'heap']
const TREE_WALKS = ['preorder', 'inorder', 'postorder']

export function validateScene(input: unknown): ValidationResult {
  let data = input
  if (typeof input === 'string') {
    try {
      data = JSON.parse(input)
    } catch (e) {
      return fail({
        code: 'JSON_PARSE',
        severity: 'error',
        message: `Not valid JSON: ${(e as Error).message}`,
        path: '(scene)',
      })
    }
  }
  const version = (data as { schemaVersion?: unknown } | null)?.schemaVersion
  if (typeof version === 'string' && !version.startsWith('1.')) {
    return fail({
      code: 'UNSUPPORTED_VERSION',
      severity: 'error',
      message: `Scene format ${version} is not supported (this engine reads 1.x).`,
      path: 'schemaVersion',
      suggestion: 'Use "1.0.0".',
    })
  }
  if (!checkSchema(data)) return { ok: false, issues: (checkSchema.errors ?? []).map(schemaIssue) }

  const scene = data as unknown as Scene
  const issues = checkMeaning(scene)
  if (issues.some((i) => i.severity === 'error')) return { ok: false, issues }
  return { ok: true, scene, issues }
}

const fail = (issue: ValidationIssue): ValidationResult => ({ ok: false, issues: [issue] })

function checkMeaning(scene: Scene): ValidationIssue[] {
  const issues: ValidationIssue[] = []
  const err = (
    code: IssueCode,
    path: string,
    message: string,
    suggestion?: string,
    targetId?: string,
  ) => issues.push({ code, severity: 'error', message, path, suggestion, targetId })

  // --- ids ---------------------------------------------------------------------------------
  const vars = new Map<string, Variable>()
  scene.variables.forEach((v, i) => {
    if (vars.has(v.id)) err('DUPLICATE_ID', `variables[${i}].id`, `Variable id "${v.id}" is used twice.`, 'Give every variable its own id.', v.id)
    vars.set(v.id, v)
  })
  const objects = new Map<string, string>() // id -> path, for elements, relations, overlays
  const claim = (id: string, path: string) => {
    if (objects.has(id)) err('DUPLICATE_ID', path, `Id "${id}" is already used at ${objects.get(id)}.`, 'Give every element, connector, overlay and scenario its own id.', id)
    else objects.set(id, path)
  }
  scene.elements.forEach((e, i) => claim(e.id, `elements[${i}].id`))
  scene.relations?.forEach((r, i) => claim(r.id, `relations[${i}].id`))
  const o = scene.overlays ?? {}
  for (const key of ['labels', 'statuses', 'metricCards', 'gauges', 'charts', 'controls', 'plots', 'equations', 'tables', 'arrays', 'graphs', 'lists', 'codes', 'workCharts'] as const) {
    o[key]?.forEach((x, i) => claim(x.id, `overlays.${key}[${i}].id`))
  }
  o.plots?.forEach((pl, i) => {
    pl.curves.forEach((c, j) => claim(c.id, `overlays.plots[${i}].curves[${j}].id`))
    pl.points?.forEach((pt, j) => claim(pt.id, `overlays.plots[${i}].points[${j}].id`))
  })
  scene.zones?.forEach((z, i) => claim(z.id, `zones[${i}].id`))
  scene.zones?.forEach((z, i) => z.members.forEach((m, j) => {
    if (!scene.elements.some((e) => e.id === m)) err('UNKNOWN_TARGET', `zones[${i}].members[${j}]`, `Zone "${z.id}" has no element "${m}".`, 'Use element ids.', m)
  }))
  scene.scenarios?.forEach((s, i) => claim(s.id, `scenarios[${i}].id`))

  // --- references --------------------------------------------------------------------------
  const used = new Set<string>()
  const needVar = (id: string | undefined, path: string) => {
    if (id === undefined) return
    used.add(id)
    if (!vars.has(id)) err('UNKNOWN_VARIABLE', path, `No variable named "${id}".`, `Declare "${id}" in variables, or use one of: ${[...vars.keys()].slice(0, 8).join(', ')}.`, id)
  }
  const needElement = (id: string | undefined, path: string) => {
    if (id !== undefined && !scene.elements.some((e) => e.id === id)) err('UNKNOWN_TARGET', path, `No element with id "${id}".`, 'Use the id of an element.', id)
  }
  scene.elements.forEach((e, i) => {
    if (e.type === 'entity') needVar(e.stateRef, `elements[${i}].stateRef`)
    if (e.type === 'crowd' && typeof e.count === 'string') needVar(e.count, `elements[${i}].count`)
    if (e.type === 'queue') {
      needVar(e.lengthRef, `elements[${i}].lengthRef`)
      if (typeof e.capacity === 'string') needVar(e.capacity, `elements[${i}].capacity`)
    }
  })
  scene.relations?.forEach((r, i) => {
    needElement(r.source, `relations[${i}].source`)
    needElement(r.target, `relations[${i}].target`)
    if (r.source === r.target) err('UNKNOWN_TARGET', `relations[${i}]`, `Connector "${r.id}" starts and ends at the same element.`, 'Connect two different elements.', r.id)
  })
  o.labels?.forEach((l, i) => {
    needElement(l.target, `overlays.labels[${i}].target`)
    needVar(l.valueRef, `overlays.labels[${i}].valueRef`)
    if (l.variant === 'value' && !l.valueRef) err('BAD_CONTROL', `overlays.labels[${i}]`, `Value label "${l.id}" needs valueRef.`, 'Add valueRef, or use variant "plain".', l.id)
  })
  o.statuses?.forEach((s, i) => {
    needElement(s.target, `overlays.statuses[${i}].target`)
    needVar(s.variableRef, `overlays.statuses[${i}].variableRef`)
    checkThresholds(s.thresholds, `overlays.statuses[${i}].thresholds`)
  })
  o.metricCards?.forEach((m, i) => {
    needVar(m.variableRef, `overlays.metricCards[${i}].variableRef`)
    if (m.thresholds) checkThresholds(m.thresholds, `overlays.metricCards[${i}].thresholds`)
  })
  o.gauges?.forEach((g, i) => {
    needVar(g.variableRef, `overlays.gauges[${i}].variableRef`)
    if (g.min >= g.max) err('BAD_RANGE', `overlays.gauges[${i}]`, `Gauge "${g.id}" has min ${g.min} >= max ${g.max}.`, 'Make min smaller than max.', g.id)
    if (g.thresholds) checkThresholds(g.thresholds, `overlays.gauges[${i}].thresholds`)
  })
  o.charts?.forEach((c, i) =>
    c.series.forEach((s, j) => needVar(s.variableRef, `overlays.charts[${i}].series[${j}].variableRef`)),
  )

  // --- mathematics: plots, equations, value tables ------------------------------------------
  const curveIds = new Set<string>()
  o.plots?.forEach((pl) => pl.curves.forEach((c) => curveIds.add(c.id)))
  o.plots?.forEach((pl, i) => {
    const base = `overlays.plots[${i}]`
    if (typeof pl.xMin === 'number' && typeof pl.xMax === 'number' && pl.xMin >= pl.xMax) err('BAD_RANGE', base, `Plot "${pl.id}" has xMin ${pl.xMin} >= xMax ${pl.xMax}.`, 'Make xMin smaller than xMax.', pl.id)
    if (typeof pl.yMin === 'number' && typeof pl.yMax === 'number' && pl.yMin >= pl.yMax) err('BAD_RANGE', base, `Plot "${pl.id}" has yMin ${pl.yMin} >= yMax ${pl.yMax}.`, 'Make yMin smaller than yMax.', pl.id)
    // an axis limit may name a variable, so the chart rescales with the inputs
    for (const k of ['xMin', 'xMax', 'yMin', 'yMax'] as const) if (typeof pl[k] === 'string') needVar(pl[k] as string, `${base}.${k}`)
    pl.curves.forEach((c, j) => {
      try {
        for (const n of dependencies(parse(c.expression))) {
          used.add(n)
          if (n !== 'x' && !vars.has(n) && !(n in CONSTANTS)) err('UNKNOWN_VARIABLE', `${base}.curves[${j}].expression`, `Curve "${c.id}" uses unknown name "${n}".`, `Use x, a declared variable (${[...vars.keys()].slice(0, 6).join(', ')}), pi or e.`, n)
        }
      } catch (e) {
        const at = e instanceof ExprError ? ` at position ${e.position}` : ''
        err('EXPR_SYNTAX', `${base}.curves[${j}].expression`, `Curve "${c.id}" is invalid${at}: ${(e as Error).message}.`, 'Write it like a*x^2 + b*x + c. Use * between a number and x. Functions: sin cos tan exp ln sqrt abs min max.', c.id)
      }
    })
    pl.points?.forEach((pt, j) => {
      needVar(pt.xRef, `${base}.points[${j}].xRef`)
      if (!pl.curves.some((c) => c.id === pt.curve)) err('UNKNOWN_TARGET', `${base}.points[${j}].curve`, `Point "${pt.id}" sits on curve "${pt.curve}", which is not in this plot.`, `Use one of: ${pl.curves.map((c) => c.id).join(', ')}.`, pt.curve)
      const v = vars.get(pt.xRef)
      if (v && roleOf(v) === 'input' && (v.constraints?.min === undefined || v.constraints?.max === undefined)) err('BAD_CONTROL', `${base}.points[${j}].xRef`, `Draggable point "${pt.id}" needs "${pt.xRef}" to have min and max.`, 'Add constraints with min and max.', pt.xRef)
    })
  })
  o.equations?.forEach((eq, i) => {
    for (const m of eq.template.matchAll(/\{([A-Za-z][A-Za-z0-9_]*)\}/g)) needVar(m[1], `overlays.equations[${i}].template`)
  })
  o.tables?.forEach((t, i) => {
    if (!curveIds.has(t.curve)) err('UNKNOWN_TARGET', `overlays.tables[${i}].curve`, `Table "${t.id}" uses curve "${t.curve}", which no plot defines.`, `Use one of: ${[...curveIds].join(', ') || '(no curves yet)'}.`, t.curve)
  })

  // --- algorithms: the trace model and the panels that show it ---------------------------------
  o.graphs?.forEach((g, i) => {
    const base = `overlays.graphs[${i}]`
    const ids = new Set<string>()
    g.nodes.forEach((n, j) => {
      if (ids.has(n.id)) err('DUPLICATE_ID', `${base}.nodes[${j}].id`, `Two nodes in "${g.id}" are called "${n.id}".`, 'Give every node its own id.', n.id)
      ids.add(n.id)
    })
    const node = (id: string, path: string) => {
      if (!ids.has(id)) err('UNKNOWN_TARGET', path, `No node "${id}" in graph "${g.id}".`, `Use one of: ${[...ids].join(', ')}.`, id)
    }
    node(g.start, `${base}.start`)
    g.edges.forEach((e, j) => {
      node(e.from, `${base}.edges[${j}].from`)
      node(e.to, `${base}.edges[${j}].to`)
      if (e.from === e.to) err('UNKNOWN_TARGET', `${base}.edges[${j}]`, `An edge starts and ends at "${e.from}".`, 'Connect two different nodes.', e.from)
      if (scene.trace?.graph === g.id && scene.trace.algorithm === 'dijkstra' && e.weight === undefined) err('BAD_RANGE', `${base}.edges[${j}].weight`, `Dijkstra needs a weight on every edge.`, 'Add "weight": a positive number.')
    })
    if (scene.trace?.graph === g.id && TREE_WALKS.includes(scene.trace.algorithm)) {
      const seen = new Set<string>()
      g.edges.forEach((e, j) => {
        if (!e.side) err('BAD_RANGE', `${base}.edges[${j}].side`, `A tree edge needs "side": "left" or "right".`, 'Say which child it leads to.')
        const key = `${e.from}:${e.side}`
        if (e.side && seen.has(key)) err('DUPLICATE_ID', `${base}.edges[${j}]`, `Node "${e.from}" has two ${e.side} children.`, 'A binary tree node has at most one left and one right child.', e.from)
        seen.add(key)
      })
    }
  })
  const tr = scene.trace
  if (tr) {
    const sorting = SORTS.includes(tr.algorithm)
    if (tr.kind === 'sort' && !sorting) err('BAD_SIM_BINDING', 'trace.algorithm', `"${tr.algorithm}" is not a sorting algorithm.`, `Use one of: ${SORTS.join(', ')}.`)
    if (tr.kind === 'graph' && sorting) err('BAD_SIM_BINDING', 'trace.algorithm', `"${tr.algorithm}" is a sorting algorithm, but the trace kind is graph.`, 'Use bfs, dfs, dijkstra, preorder, inorder or postorder.')
    if (tr.kind === 'sort' && !tr.values) err('BAD_SIM_BINDING', 'trace.values', 'A sort trace needs "values".', 'Add 2 to 16 whole numbers.')
    if (tr.kind === 'graph') {
      if (!tr.graph) err('BAD_SIM_BINDING', 'trace.graph', 'A graph trace needs "graph".', 'Name the id of a graph panel in overlays.graphs.')
      else if (!o.graphs?.some((g) => g.id === tr.graph)) err('UNKNOWN_TARGET', 'trace.graph', `No graph panel "${tr.graph}".`, `Use one of: ${(o.graphs ?? []).map((g) => g.id).join(', ') || '(add overlays.graphs)'}.`, tr.graph)
    }
    for (const [name, ref] of Object.entries(tr.outputs ?? {})) {
      needVar(ref, `trace.outputs.${name}`)
      const v = vars.get(ref)
      if (v && roleOf(v) !== 'output') err('BAD_SIM_BINDING', `trace.outputs.${name}`, `"${ref}" has role "${roleOf(v)}" but trace outputs must be output variables.`, `Change the role of "${ref}" to "output".`, ref)
    }
  }
  const needTrace = (items: { id: string }[] | undefined, key: string, wants: (t: NonNullable<Scene['trace']>) => boolean, why: string) =>
    items?.forEach((x, i) => {
      if (!tr) err('BAD_SIM_BINDING', `overlays.${key}[${i}]`, `Panel "${x.id}" shows a trace model, but the scene has no "trace".`, 'Add "trace".', x.id)
      else if (!wants(tr)) err('BAD_SIM_BINDING', `overlays.${key}[${i}]`, `Panel "${x.id}" ${why}.`, 'Remove it, or change the trace.', x.id)
    })
  needTrace(o.arrays, 'arrays', (t) => t.kind === 'sort', 'needs a sorting trace')
  needTrace(o.workCharts, 'workCharts', (t) => t.kind === 'sort', 'compares sorting algorithms')
  needTrace(o.codes, 'codes', () => true, '')
  o.graphs?.forEach((g, i) => { if (tr && tr.graph !== g.id && tr.kind === 'graph') err('BAD_SIM_BINDING', `overlays.graphs[${i}]`, `The trace runs on "${tr.graph}", not on "${g.id}".`, 'Have one graph panel, the one the trace names.', g.id) })
  o.lists?.forEach((l, i) => {
    const t = tr
    if (!t) return err('BAD_SIM_BINDING', `overlays.lists[${i}]`, `List "${l.id}" shows a trace model, but the scene has no "trace".`, 'Add "trace".', l.id)
    if (o.controls?.some((c) => c.kind === 'algorithm')) {
      // the learner can switch algorithm, so any list of this family is fine; the panel stays hidden while the algorithm has no such list
      const family = t.kind === 'sort' ? ['calls', 'tree'] : ['queue', 'waiting', 'calls', 'visited']
      if (!family.includes(l.list)) err('BAD_SIM_BINDING', `overlays.lists[${i}].list`, `The "${l.list}" list does not exist for ${t.kind === 'sort' ? 'sorting' : 'graph'} algorithms.`, `Use one of: ${family.join(', ')}.`, l.id)
      return
    }
    if (!listsFor(t.algorithm).includes(l.list)) err('BAD_SIM_BINDING', `overlays.lists[${i}].list`, `The "${l.list}" list does not exist for ${t.algorithm}.`, `${t.algorithm} has: ${listsFor(t.algorithm).join(', ') || 'no lists'}.`, l.id)
  })

  function checkThresholds(list: { upTo: number }[], path: string) {
    for (let i = 1; i < list.length; i++) {
      if (list[i].upTo <= list[i - 1].upTo) {
        err('BAD_RANGE', `${path}[${i}].upTo`, `Thresholds must increase, but ${list[i].upTo} <= ${list[i - 1].upTo}.`, 'List thresholds from lowest to highest "upTo".')
      }
    }
  }

  // --- variables: roles, ranges, formulas ---------------------------------------------------
  const deps = new Map<string, string[]>()
  scene.variables.forEach((v, i) => {
    const path = `variables[${i}]`
    const role = roleOf(v)
    if (role === 'derived' && v.expression === undefined) err('ROLE_MISMATCH', path, `Derived variable "${v.id}" has no expression.`, 'Add "expression", or change the role.', v.id)
    if (role !== 'derived' && v.expression !== undefined) err('ROLE_MISMATCH', path, `Variable "${v.id}" has an expression but role "${role}".`, 'Use role "derived", or remove the expression.', v.id)
    const c = v.constraints
    if (c?.min !== undefined && c.max !== undefined && c.min > c.max) err('BAD_RANGE', `${path}.constraints`, `Variable "${v.id}": min ${c.min} > max ${c.max}.`, 'Swap them.', v.id)
    if ((typeof v.initialValue === 'boolean') !== (v.type === 'boolean')) err('BAD_RANGE', `${path}.initialValue`, `Variable "${v.id}" is ${v.type} but starts as ${typeof v.initialValue}.`, 'Make type and initialValue agree.', v.id)
    if (typeof v.initialValue === 'number') {
      if (c?.min !== undefined && v.initialValue < c.min || c?.max !== undefined && v.initialValue > c.max) err('BAD_RANGE', `${path}.initialValue`, `Variable "${v.id}" starts at ${v.initialValue}, outside ${c?.min ?? '-∞'}..${c?.max ?? '∞'}.`, 'Start inside the allowed range.', v.id)
      if (v.type === 'integer' && !Number.isInteger(v.initialValue)) err('BAD_RANGE', `${path}.initialValue`, `Integer variable "${v.id}" starts at ${v.initialValue}.`, 'Use a whole number.', v.id)
    }
    if (v.expression !== undefined) {
      try {
        const names = [...dependencies(parse(v.expression))]
        names.forEach((n) => {
          used.add(n)
          if (!vars.has(n) && !(n in CONSTANTS)) err('UNKNOWN_VARIABLE', `${path}.expression`, `Formula for "${v.id}" uses unknown variable "${n}".`, 'Declare it, or fix the name.', n)
        })
        deps.set(v.id, names)
      } catch (e) {
        const at = e instanceof ExprError ? ` at position ${e.position}` : ''
        err('EXPR_SYNTAX', `${path}.expression`, `Formula for "${v.id}" is invalid${at}: ${(e as Error).message}.`, 'Use numbers, variable ids, + - * / % ^, comparisons, && || !, cond ? a : b and min/max/abs/round/floor/ceil/sqrt/clamp.', v.id)
      }
    }
  })
  // formula cycles: a variable that (through other formulas) depends on itself
  const visiting = new Set<string>()
  const done = new Set<string>()
  const visit = (id: string, trail: string[]) => {
    if (done.has(id)) return
    if (visiting.has(id)) {
      err('EXPR_CYCLE', 'variables', `Formulas depend on each other in a loop: ${[...trail.slice(trail.indexOf(id)), id].join(' -> ')}.`, 'Break the loop: one of these must not read the others.', id)
      return
    }
    visiting.add(id)
    ;(deps.get(id) ?? []).forEach((d) => visit(d, [...trail, id]))
    visiting.delete(id)
    done.add(id)
  }
  deps.forEach((_, id) => visit(id, []))

  // --- simulation ---------------------------------------------------------------------------
  const sim = scene.simulation
  if (sim) {
    for (const [group, required, roles] of [
      ['params', QUEUE_PARAMS, ['input', 'derived']],
      ['outputs', QUEUE_OUTPUTS, ['output']],
    ] as const) {
      for (const name of required) {
        const ref = sim[group][name]
        if (ref === undefined) {
          err('MISSING_SIM_BINDING', `simulation.${group}`, `The queue model needs "${name}" in ${group}.`, `Add "${name}": "<variable id>".`)
          continue
        }
        needVar(ref, `simulation.${group}.${name}`)
        const v = vars.get(ref)
        if (v && !(roles as readonly string[]).includes(roleOf(v))) err('BAD_SIM_BINDING', `simulation.${group}.${name}`, `"${ref}" has role "${roleOf(v)}" but ${group} must be ${roles.join(' or ')}.`, `Change the role of "${ref}".`, ref)
      }
      for (const name of Object.keys(sim[group])) {
        if (!(required as readonly string[]).includes(name)) err('BAD_SIM_BINDING', `simulation.${group}.${name}`, `The queue model has no ${group.slice(0, -1)} called "${name}".`, `Use: ${required.join(', ')}.`)
      }
    }
  }
  scene.variables.forEach((v, i) => {
    if (roleOf(v) === 'output' && !Object.values(sim?.outputs ?? {}).includes(v.id) && !Object.values(scene.trace?.outputs ?? {}).includes(v.id)) err('ROLE_MISMATCH', `variables[${i}].role`, `Output variable "${v.id}" is not produced by the simulation or the trace.`, 'Map it in simulation.outputs or trace.outputs, or change its role.', v.id)
  })

  // --- controls and scenarios ---------------------------------------------------------------
  o.controls?.forEach((c, i) => {
    const path = `overlays.controls[${i}]`
    if (c.kind === 'action') {
      if (!c.action) err('BAD_CONTROL', path, `Action control "${c.id}" needs "action".`, 'Use start, pause, step or reset.', c.id)
      if (!sim) err('BAD_CONTROL', path, `Control "${c.id}" controls a simulation, but the scene has none.`, 'Add a "simulation".', c.id)
    } else if (c.kind === 'algorithm' || c.kind === 'values') {
      if (!scene.trace) err('BAD_CONTROL', path, `Control "${c.id}" changes the trace, but the scene has none.`, 'Add "trace".', c.id)
      else if (c.kind === 'values' && scene.trace.kind !== 'sort') err('BAD_CONTROL', path, `Control "${c.id}" edits the list to sort, but the trace is not a sort.`, 'Remove it.', c.id)
    } else if (c.kind === 'point') {
      if (c.variableRefs?.length !== 2) { err('BAD_CONTROL', path, `Point control "${c.id}" needs "variableRefs" with two variables.`, 'Name the x and y input variables.', c.id); return }
      c.variableRefs.forEach((ref, j) => {
        needVar(ref, `${path}.variableRefs[${j}]`)
        const v = vars.get(ref)
        if (v && (roleOf(v) !== 'input' || v.type === 'boolean')) err('NOT_WRITABLE', `${path}.variableRefs[${j}]`, `"${v.id}" must be a numeric input variable.`, 'Use input variables.', v.id)
      })
    } else if (c.kind === 'scenario') {
      if (!scene.scenarios?.length) err('BAD_CONTROL', path, `Scenario control "${c.id}" needs scenarios.`, 'Add "scenarios".', c.id)
    } else {
      if (!c.variableRef) { err('BAD_CONTROL', path, `Control "${c.id}" needs "variableRef".`, 'Name the input variable it changes.', c.id); return }
      needVar(c.variableRef, `${path}.variableRef`)
      const v = vars.get(c.variableRef)
      if (!v) return
      if (roleOf(v) !== 'input') {
        err('NOT_WRITABLE', `${path}.variableRef`, `"${v.id}" is ${roleOf(v)}, so a learner cannot change it.`, 'Control an input variable.', v.id)
        return
      }
      if (c.kind === 'toggle' && v.type !== 'boolean') err('BAD_CONTROL', path, `Toggle "${c.id}" needs a boolean variable; "${v.id}" is ${v.type}.`, 'Use a slider or number.', c.id)
      if (c.kind !== 'toggle' && v.type === 'boolean') err('BAD_CONTROL', path, `"${c.kind}" "${c.id}" needs a number; "${v.id}" is boolean.`, 'Use a toggle.', c.id)
      if (c.kind === 'choice' && (c.options?.length ?? 0) < 2) err('BAD_CONTROL', path, `Choice "${c.id}" needs at least two options.`, 'Add "options" with a label and value each.', c.id)
      if (c.kind === 'slider' && (v.constraints?.min === undefined || v.constraints.max === undefined)) err('BAD_CONTROL', path, `Slider "${c.id}" needs min and max on "${v.id}".`, 'Add constraints.min and constraints.max.', c.id)
    }
  })
  scene.scenarios?.forEach((s, i) => {
    for (const [id, value] of Object.entries(s.values)) {
      const path = `scenarios[${i}].values.${id}`
      const v = vars.get(id)
      if (!v) { err('BAD_SCENARIO', path, `Scenario "${s.id}" sets unknown variable "${id}".`, 'Use an input variable id.', id); continue }
      used.add(id)
      if (roleOf(v) !== 'input') err('BAD_SCENARIO', path, `Scenario "${s.id}" sets "${id}", which is ${roleOf(v)}.`, 'Scenarios can only set input variables.', id)
      else if ((typeof value === 'boolean') !== (v.type === 'boolean')) err('BAD_SCENARIO', path, `Scenario "${s.id}": "${id}" is ${v.type}, not ${typeof value}.`, 'Match the variable type.', id)
      else if (typeof value === 'number' && (v.constraints?.min !== undefined && value < v.constraints.min || v.constraints?.max !== undefined && value > v.constraints.max)) err('BAD_SCENARIO', path, `Scenario "${s.id}": ${id} = ${value} is outside ${v.constraints?.min ?? '-∞'}..${v.constraints?.max ?? '∞'}.`, 'Use a value inside the range.', id)
    }
  })

  // --- lesson timeline ----------------------------------------------------------------------
  if (scene.timeline) {
    const elementIds = new Set(scene.elements.map((e) => e.id))
    const relationIds = new Set((scene.relations ?? []).map((r) => r.id))
    const panelIds = new Set<string>(
      [scene.zones, o.metricCards, o.gauges, o.charts, o.plots, o.equations, o.tables, o.arrays, o.graphs, o.lists, o.codes, o.workCharts].flatMap((list) => (list ?? []).map((x) => x.id)),
    )
    const everShown = new Set<string>()
    const stepIds = new Set<string>()
    scene.timeline.steps.forEach((step, i) => {
      const path = `timeline.steps[${i}]`
      step.camera?.focus?.forEach((t, k) => {
        if (!elementIds.has(t)) err('UNKNOWN_TARGET', `${path}.camera.focus[${k}]`, `No element with id "${t}" to bring to the middle.`, 'Use the id of an element.', t)
      })
      if (stepIds.has(step.id)) err('DUPLICATE_ID', `${path}.id`, `Step id "${step.id}" is used twice.`, 'Give every step its own id.', step.id)
      stepIds.add(step.id)
      step.actions.forEach((a, j) => {
        const where = `${path}.actions[${j}]`
        if ((a.type === 'highlight' || a.type === 'flow' || a.type === 'note') && a.cue && !step.narration.toLowerCase().includes(a.cue.trim().toLowerCase())) {
          err('UNKNOWN_TARGET', `${where}.cue`, `The cue "${a.cue}" does not appear in this step's narration.`, 'Copy a few words from the narration, or remove the cue.', a.cue)
        }
        if (a.type === 'show' || a.type === 'hide' || a.type === 'highlight') {
          a.targets.forEach((t, k) => {
            const allowed = a.type === 'highlight' ? elementIds.has(t) : elementIds.has(t) || panelIds.has(t)
            if (allowed) {
              if (a.type === 'show') everShown.add(t)
              return
            }
            const why = relationIds.has(t)
              ? `"${t}" is a connector. Connectors appear by themselves once both ends are visible.`
              : `No ${a.type === 'highlight' ? 'element' : 'element, metric card, gauge or chart'} with id "${t}".`
            err('UNKNOWN_TARGET', `${where}.targets[${k}]`, why, 'Use the id of an element' + (a.type === 'highlight' ? '.' : ', metric card, gauge or chart.'), t)
          })
        } else if (a.type === 'note') {
          if (!elementIds.has(a.target)) err('UNKNOWN_TARGET', `${where}.target`, `No element with id "${a.target}" to pin a note to.`, 'Use the id of an element.', a.target)
        } else if (a.type === 'flow') {
          if (!relationIds.has(a.connector)) err('UNKNOWN_TARGET', `${where}.connector`, `No connector with id "${a.connector}".`, 'Use the id of an entry in "relations".', a.connector)
        } else {
          const v = vars.get(a.variable)
          used.add(a.variable)
          if (!v) err('UNKNOWN_VARIABLE', `${where}.variable`, `No variable named "${a.variable}".`, 'Declare it in variables.', a.variable)
          else if (roleOf(v) !== 'input') err('NOT_WRITABLE', `${where}.variable`, `A step can only set input variables; "${v.id}" is ${roleOf(v)}.`, 'Make it role "input", or set a different variable.', v.id)
          else if ((typeof a.value === 'boolean') !== (v.type === 'boolean')) err('BAD_RANGE', `${where}.value`, `"${v.id}" is ${v.type}, not ${typeof a.value}.`, 'Match the variable type.', v.id)
          else if (typeof a.value === 'number' && ((v.constraints?.min !== undefined && a.value < v.constraints.min) || (v.constraints?.max !== undefined && a.value > v.constraints.max))) err('BAD_RANGE', `${where}.value`, `${v.id} = ${a.value} is outside ${v.constraints?.min ?? '-∞'}..${v.constraints?.max ?? '∞'}.`, 'Use a value inside the range.', v.id)
        }
      })
    })
    scene.elements.forEach((e, i) => {
      if (!everShown.has(e.id)) issues.push({ code: 'NEVER_SHOWN', severity: 'warning', message: `Element "${e.id}" is never shown by any step, so the learner never sees it.`, path: `elements[${i}]`, targetId: e.id, suggestion: 'Add it to a "show" action, or remove it.' })
    })
  }

  scene.variables.forEach((v, i) => {
    if (!used.has(v.id) && !Object.values(sim?.params ?? {}).includes(v.id)) {
      issues.push({ code: 'UNUSED_VARIABLE', severity: 'warning', message: `Variable "${v.id}" is never used.`, path: `variables[${i}]`, targetId: v.id, suggestion: 'Remove it, or show it in a metric card, gauge or chart.' })
    }
  })
  return issues
}
