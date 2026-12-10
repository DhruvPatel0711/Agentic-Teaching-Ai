// A small, safe formula language for derived variables. No eval, no JavaScript: formulas are
// parsed into a tree and evaluated by this file only.
//
//   numbers, true/false, pi and e, variable ids, ( ), unary - and !, ^ (power), * / %, + -,
//   < <= > >= == !=, &&, ||, cond ? a : b, and the functions listed in FUNCTIONS.
//
// A value that cannot be computed (unknown variable, divide by zero, wrong type) is `null`,
// meaning "unavailable". null spreads through the formula; it never silently becomes 0.

export type Value = number | boolean | null

export type Node =
  | { k: 'num'; v: number }
  | { k: 'bool'; v: boolean }
  | { k: 'var'; name: string }
  | { k: 'un'; op: '-' | '!'; a: Node }
  | { k: 'bin'; op: string; a: Node; b: Node }
  | { k: 'tern'; c: Node; a: Node; b: Node }
  | { k: 'call'; fn: string; args: Node[] }

export class ExprError extends Error {
  readonly position: number
  constructor(message: string, position: number) {
    super(message)
    this.position = position
  }
}

const FUNCTIONS: Record<string, { arity: number; run: (...a: number[]) => number }> = {
  min: { arity: 2, run: Math.min },
  max: { arity: 2, run: Math.max },
  abs: { arity: 1, run: Math.abs },
  round: { arity: 1, run: Math.round },
  floor: { arity: 1, run: Math.floor },
  ceil: { arity: 1, run: Math.ceil },
  sqrt: { arity: 1, run: Math.sqrt },
  clamp: { arity: 3, run: (x, lo, hi) => Math.min(Math.max(x, lo), hi) },
  // for the Mathematics kit (angles are in radians); results that are not real numbers become null
  sin: { arity: 1, run: Math.sin },
  cos: { arity: 1, run: Math.cos },
  tan: { arity: 1, run: Math.tan },
  exp: { arity: 1, run: Math.exp },
  ln: { arity: 1, run: Math.log },
  log10: { arity: 1, run: Math.log10 },
  // for calculators and probability: whole numbers only, anything else is not a number (null)
  fact: { arity: 1, run: (n) => (Number.isInteger(n) && n >= 0 && n <= 170 ? product(1, n) : NaN) },
  nCr: { arity: 2, run: (n, k) => (Number.isInteger(n) && Number.isInteger(k) && n >= 0 && k >= 0 && k <= n ? choose(n, k) : NaN) },
}

function product(from: number, to: number): number {
  let p = 1
  for (let i = from; i <= to; i++) p *= i
  return p
}

/** n choose k, multiplied and divided step by step so it stays exact for large n. */
function choose(n: number, k: number): number {
  const m = Math.min(k, n - k)
  let c = 1
  for (let i = 1; i <= m; i++) c = (c * (n - m + i)) / i
  return Math.round(c)
}

/** Names a formula may use without declaring them. A declared variable of the same name wins. */
export const CONSTANTS: Readonly<Record<string, number>> = { pi: Math.PI, e: Math.E }

type Token = { t: 'num' | 'id' | 'op'; s: string; at: number }

function tokenize(src: string): Token[] {
  const out: Token[] = []
  const re = /\s*(?:(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+)|([A-Za-z][A-Za-z0-9_.]*)|(<=|>=|==|!=|&&|\|\||[-+*/%^()<>!?:,]))/y
  let i = 0
  while (i < src.length) {
    re.lastIndex = i
    const m = re.exec(src)
    if (!m) {
      const rest = src.slice(i)
      if (/^\s*$/.test(rest)) break
      const lead = rest.length - rest.trimStart().length
      throw new ExprError(`unexpected character "${rest[lead]}"`, i + lead)
    }
    const at = m.index + (m[0].length - m[0].trimStart().length)
    if (m[1] !== undefined) out.push({ t: 'num', s: m[1], at })
    else if (m[2] !== undefined) out.push({ t: 'id', s: m[2], at })
    else out.push({ t: 'op', s: m[3], at })
    i = re.lastIndex
  }
  return out
}

// Binary operators: higher number binds tighter. "^" is right-associative.
const BINARY: Record<string, number> = {
  '||': 1, '&&': 2,
  '==': 3, '!=': 3,
  '<': 4, '<=': 4, '>': 4, '>=': 4,
  '+': 5, '-': 5,
  '*': 6, '/': 6, '%': 6,
  '^': 8,
} // prettier-ignore

export function parse(src: string): Node {
  const tokens = tokenize(src)
  let p = 0
  const peek = () => tokens[p]
  const next = () => tokens[p++]
  const fail = (msg: string, tok = peek()): never => {
    throw new ExprError(msg, tok ? tok.at : src.length)
  }
  const expect = (s: string) => {
    const tok = next()
    if (!tok || tok.s !== s) fail(`expected "${s}"`, tok)
  }

  function ternary(): Node {
    const c = binary(0)
    if (peek()?.s === '?') {
      next()
      const a = ternary()
      expect(':')
      const b = ternary()
      return { k: 'tern', c, a, b }
    }
    return c
  }

  function binary(minPrec: number): Node {
    let left = unary()
    for (;;) {
      const tok = peek()
      const prec = tok?.t === 'op' ? BINARY[tok.s] : undefined
      if (prec === undefined || prec < minPrec) return left
      next()
      const right = binary(tok.s === '^' ? prec : prec + 1)
      left = { k: 'bin', op: tok.s, a: left, b: right }
    }
  }

  function unary(): Node {
    const tok = peek()
    if (tok?.t === 'op' && (tok.s === '-' || tok.s === '!')) {
      next()
      // -2^2 means -(2^2), as in maths
      return { k: 'un', op: tok.s, a: tok.s === '-' ? binary(7) : unary() }
    }
    return primary()
  }

  function primary(): Node {
    const tok = next()
    if (!tok) return fail('formula ends too early', tok)
    if (tok.t === 'num') return { k: 'num', v: Number(tok.s) }
    if (tok.t === 'id') {
      if (tok.s === 'true' || tok.s === 'false') return { k: 'bool', v: tok.s === 'true' }
      if (peek()?.s === '(') {
        const fn = FUNCTIONS[tok.s]
        if (!fn) return fail(`unknown function "${tok.s}"`, tok)
        next()
        const args: Node[] = []
        if (peek()?.s !== ')') {
          do args.push(ternary())
          while (peek()?.s === ',' && next())
        }
        expect(')')
        if (args.length !== fn.arity) {
          return fail(`${tok.s} takes ${fn.arity} argument${fn.arity === 1 ? '' : 's'}`, tok)
        }
        return { k: 'call', fn: tok.s, args }
      }
      return { k: 'var', name: tok.s }
    }
    if (tok.s === '(') {
      const inner = ternary()
      expect(')')
      return inner
    }
    return fail(`unexpected "${tok.s}"`, tok)
  }

  if (tokens.length === 0) throw new ExprError('formula is empty', 0)
  const tree = ternary()
  if (p < tokens.length) fail(`unexpected "${peek().s}"`)
  return tree
}

/** Names of the variables a formula reads. */
export function dependencies(node: Node, into = new Set<string>()): Set<string> {
  switch (node.k) {
    case 'var':
      into.add(node.name)
      break
    case 'un':
      dependencies(node.a, into)
      break
    case 'bin':
      dependencies(node.a, into)
      dependencies(node.b, into)
      break
    case 'tern':
      dependencies(node.c, into)
      dependencies(node.a, into)
      dependencies(node.b, into)
      break
    case 'call':
      node.args.forEach((a) => dependencies(a, into))
      break
  }
  return into
}

const isNum = (v: Value): v is number => typeof v === 'number' && Number.isFinite(v)

export function evaluate(node: Node, get: (name: string) => Value | undefined): Value {
  switch (node.k) {
    case 'num':
    case 'bool':
      return node.v
    case 'var':
      return get(node.name) ?? CONSTANTS[node.name] ?? null
    case 'un': {
      const a = evaluate(node.a, get)
      if (node.op === '-') return isNum(a) ? -a : null
      return typeof a === 'boolean' ? !a : null
    }
    case 'tern': {
      const c = evaluate(node.c, get)
      if (typeof c !== 'boolean') return null
      return evaluate(c ? node.a : node.b, get)
    }
    case 'call': {
      const args = node.args.map((a) => evaluate(a, get))
      if (!args.every(isNum)) return null
      const r = FUNCTIONS[node.fn].run(...args)
      return Number.isFinite(r) ? r : null
    }
    case 'bin': {
      const a = evaluate(node.a, get)
      const b = evaluate(node.b, get)
      if (a === null || b === null) return null
      if (node.op === '&&' || node.op === '||') {
        if (typeof a !== 'boolean' || typeof b !== 'boolean') return null
        return node.op === '&&' ? a && b : a || b
      }
      if (node.op === '==' || node.op === '!=') {
        if (typeof a !== typeof b) return null
        return node.op === '==' ? a === b : a !== b
      }
      if (!isNum(a) || !isNum(b)) return null
      let r: number | boolean
      switch (node.op) {
        case '+': r = a + b; break
        case '-': r = a - b; break
        case '*': r = a * b; break
        case '/': r = b === 0 ? NaN : a / b; break
        case '%': r = b === 0 ? NaN : a % b; break
        case '^': r = a ** b; break
        case '<': return a < b
        case '<=': return a <= b
        case '>': return a > b
        case '>=': return a >= b
        default: return null
      } // prettier-ignore
      return Number.isFinite(r) ? r : null
    }
  }
}
