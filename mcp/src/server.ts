// Aurora's MCP server: Claude (or any MCP client) draws interactive diagrams with Aurora's scene
// engine. Claude writes what a diagram shows; this server checks it with the app's own rules,
// saves it as a playable HTML file, and, in chats that support MCP Apps, plays it inline.
// Needs only Node: no Python, no database, no running app.
//
// Settings (all optional): AURORA_HOME, where diagrams and the call log go (default ~/Aurora);
// AURORA_MCP_LOG, the call log file ("off" turns it off); AURORA_API_URL, a running Aurora app to
// also save each diagram into and to speak with (for example http://localhost:8000); AURORA_VOICE,
// "off" for silent diagrams.
import { registerAppResource, registerAppTool, RESOURCE_MIME_TYPE } from '@modelcontextprotocol/ext-apps/server'
import { McpServer } from '@modelcontextprotocol/server'
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { z } from 'zod'
import schema from '../../frontend/src/engine/schema/scene.schema.json'
import { validateScene, type ValidationIssue } from '../../frontend/src/engine/validate/validate'
import { narrate, VOICE } from './voice'
import algorithm from '../../frontend/src/fixtures/scenes/bubble-sort.json'
import lesson from '../../frontend/src/fixtures/scenes/dns-lesson.json'
import comparison from '../../frontend/src/fixtures/scenes/latency-lesson.json'
import explorer from '../../frontend/src/fixtures/scenes/quadratic-explorer.json'
import calculator from '../../frontend/src/fixtures/scenes/sip-calculator.json'
import probability from '../../frontend/src/fixtures/scenes/binomial-probability.json'
import photosynthesis from '../../frontend/src/fixtures/scenes/photosynthesis.json'
import type { Scene } from '../../frontend/src/engine/schema/types.generated'
import { results, resultsText } from './calc'

const VERSION = '0.3.0'
const PLAYER = 'ui://aurora/player.html'
const TEMPLATES = { lesson, comparison, process: photosynthesis, explorer, algorithm, calculator, probability } as const
const MIN_STEPS = 3 // the app's rule: a lesson with a Play button has at least three steps

export type Settings = { home: string; log: string; api?: string; dist: string; voice: boolean; voiceBudgetMs: number }

export function settings(env = process.env): Settings {
  const home = env.AURORA_HOME ?? join(homedir(), 'Aurora')
  return {
    home,
    log: env.AURORA_MCP_LOG ?? join(home, 'logs', 'mcp-calls.jsonl'),
    api: env.AURORA_API_URL?.replace(/\/$/, ''),
    dist: dirname(fileURLToPath(import.meta.url)), // the built pages sit beside the server
    voice: env.AURORA_VOICE !== 'off',
    voiceBudgetMs: 40_000, // inside a chat's patience for one tool call
  }
}

type Result = { content: { type: 'text'; text: string }[]; structuredContent?: Record<string, unknown>; isError?: boolean; _meta?: Record<string, unknown> }
const text = (t: string, extra: Partial<Result> = {}): Result => ({ content: [{ type: 'text', text: t }], ...extra })

/** One JSON line per call: when, which tool, its arguments, what it returned or the error, ms. Never stdout. */
function logged<A>(s: Settings, tool: string, run: (args: A) => Promise<Result> | Result) {
  return async (args: A): Promise<Result> => {
    const start = performance.now()
    const entry: Record<string, unknown> = { at: new Date().toISOString(), tool, args: clip(args) }
    try {
      const out = await run(args)
      entry[out.isError ? 'error' : 'result'] = clip(out.isError ? out.content[0]?.text : out.structuredContent ?? out.content[0]?.text)
      return out
    } catch (e) {
      entry.error = String(e)
      throw e
    } finally {
      entry.ms = Math.round(performance.now() - start)
      if (s.log !== 'off') {
        try {
          mkdirSync(dirname(s.log), { recursive: true })
          appendFileSync(s.log, JSON.stringify(entry) + '\n')
        } catch {
          // a log that cannot be written never breaks the tool
        }
      }
    }
  }
}

/** Keeps one log line readable: a very long value is cut and says how long it was. */
function clip(value: unknown, limit = 20_000): unknown {
  const t = JSON.stringify(value) ?? ''
  return t.length <= limit ? value : `${t.slice(0, limit)}... (${t.length} chars)`
}

/** Everything wrong with a scene, as lines Claude can act on; empty when it may be drawn. */
export function problems(scene: unknown): string[] {
  const check = validateScene(scene)
  const issues: ValidationIssue[] = check.ok ? [] : check.issues.filter((i) => i.severity === 'error')
  const lines = issues.map((i) => {
    const where = i.path && !i.message.startsWith(`${i.path}:`) ? `${i.path}: ` : ''
    return `${where}${i.message}${i.suggestion ? ` Fix: ${i.suggestion}` : ''}`
  })
  const steps = (scene as { timeline?: { steps?: unknown[] } })?.timeline?.steps
  if (check.ok && steps && steps.length < MIN_STEPS) lines.push(`timeline.steps: a lesson needs at least ${MIN_STEPS} steps. Fix: write 4 to 7 steps.`)
  return lines
}

/** A file name from a title: letters, digits and dashes. */
export const slug = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'diagram'

/** JSON that can sit inside a script tag without ending it. */
const scriptSafe = (t: string) => t.replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')
const escapeHtml = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function createServer(s: Settings = settings()) {
  const visuals = join(s.home, 'visuals')
  const server = new McpServer(
    { name: 'aurora', title: 'Aurora', version: VERSION },
    {
      instructions:
        'Aurora draws interactive diagrams you can step through, and calculators that work out exact answers. ' +
        'First check list_visuals: if one already fits, reuse it (calculate for new numbers, get_visual to change it). ' +
        'Pick the kind: a computer system of parts passing things along (networks, servers, pipelines) is a lesson or ' +
        'comparison; a natural process or structure (photosynthesis, the water cycle, the heart, a cell, an atom) ' +
        'is a process: a flat diagram of round figures with nature symbols, never servers; the learner putting in their own numbers (SIP, EMI, loans, interest, probability) is a ' +
        'calculator or probability, written as formulas, never numbers you worked out; a function to explore is ' +
        'an explorer; an algorithm is algorithm. Call get_template with that kind, change it to the topic, then ' +
        'draw_scene. Leave out positions: Aurora lays scenes out itself. If draw_scene lists problems, fix exactly ' +
        'those and call it again. Quote the numbers draw_scene and calculate return; do not compute them yourself.',
    },
  )

  registerAppTool(
    server,
    'draw_scene',
    {
      title: 'Draw a diagram',
      description:
        'Check a scene and draw it: it plays in the chat where the chat can show it, and is saved as an HTML ' +
        'file that opens in any browser. Use it when a diagram would explain better than words: how something ' +
        'works, a process, a comparison, an algorithm. Start from get_template. A scene with problems is not ' +
        'saved; the error lists each problem, where it is and how to fix it.',
      inputSchema: z.object({ scene: z.record(z.string(), z.unknown()).describe('The scene, in the shape get_template shows.') }),
      _meta: { ui: { resourceUri: PLAYER } },
    },
    logged(s, 'draw_scene', async ({ scene }: { scene: Record<string, unknown> }) => {
      const found = problems(scene)
      if (found.length) {
        const shown = found.slice(0, 12).map((p, n) => `${n + 1}. ${p}`).join('\n')
        const more = found.length > 12 ? `\n...and ${found.length - 12} more.` : ''
        return text(`Nothing was saved; fix these and call draw_scene again:\n${shown}${more}`, { isError: true })
      }
      const title = String((scene.metadata as { title?: string }).title)
      const name = slug(title)
      mkdirSync(visuals, { recursive: true })
      writeFileSync(join(visuals, `${name}.json`), JSON.stringify(scene, null, 2))
      // the narration, spoken once in Aurora's voice and kept in the diagram
      const steps = ((scene.timeline as { steps?: { narration?: string }[] } | undefined)?.steps ?? []).map((st) => st.narration ?? '')
      const voiced = s.voice && steps.some((t) => t.trim())
        ? await narrate(steps, { api: s.api, models: join(s.home, 'models'), cache: join(s.home, 'voice'), budgetMs: s.voiceBudgetMs })
        : { clips: {}, missing: 0 }
      const page = readFileSync(join(s.dist, 'share.html'), 'utf8')
        .replace('__TUTOR_TITLE__', () => escapeHtml(title))
        .replace('__TUTOR_PAYLOAD__', () => scriptSafe(JSON.stringify(scene)))
        .replace('__AURORA_VOICE__', () => scriptSafe(JSON.stringify(voiced.clips)))
      const file = join(visuals, `${name}.html`)
      writeFileSync(file, page)
      const spoken = Object.keys(voiced.clips).length
      const out: Record<string, unknown> = { title, file, open: pathToFileURL(file).href, voice: { name: VOICE, steps: spoken, missing: voiced.missing } }
      if (s.api) {
        try {
          const r = await fetch(`${s.api}/api/scenes`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ scene }), signal: AbortSignal.timeout(5000) })
          if (r.ok) out.library = `saved in Aurora as ${(await r.json()).id}`
        } catch {
          // the app is not running: the file is enough
        }
      }
      const worked = resultsText(results(scene as unknown as Scene))
      const voiceNote = voiced.missing ? ` ${voiced.missing} step(s) have no voice yet (the voice is still loading); draw it again in a minute to add it.` : ''
      return {
        ...text(`Drew "${title}". It plays in the chat where the chat can show it; the file opens in any browser: ${out.open}${voiceNote}${worked ? `

${worked}` : ''}`, { structuredContent: out }),
        _meta: { 'aurora/voice': voiced.clips }, // for the in-chat player; kept out of Claude's context
      }
    }),
  )

  server.registerTool(
    'get_template',
    {
      title: 'Get an example scene',
      description:
        'A working example scene to start from. lesson: a process told in steps (a DNS lookup). comparison: ' +
        'two ways side by side (a far server against a nearby copy). process: a flat diagram of a natural ' +
        'process in steps (photosynthesis), for biology, chemistry and earth science. explorer: maths with sliders (a parabola). ' +
        "algorithm: an algorithm run step by step (bubble sort). calculator: the learner's numbers in, exact " +
        'money results out (an SIP). probability: the chance of k successes in n tries.',
      inputSchema: z.object({ kind: z.enum(['lesson', 'comparison', 'process', 'explorer', 'algorithm', 'calculator', 'probability']) }),
    },
    logged(s, 'get_template', ({ kind }: { kind: keyof typeof TEMPLATES }) => text(JSON.stringify(TEMPLATES[kind]))),
  )

  server.registerTool(
    'list_visuals',
    {
      title: 'List saved diagrams',
      description: 'The diagrams drawn so far (newest first, at most 20), optionally only those whose name contains every word of the query.',
      inputSchema: z.object({ query: z.string().optional() }),
    },
    logged(s, 'list_visuals', ({ query = '' }: { query?: string }) => {
      const words = query.toLowerCase().split(/\s+/).filter(Boolean)
      const names = existsSync(visuals) ? readdirSync(visuals).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)) : []
      const found = names.filter((n) => words.every((w) => n.includes(w))).slice(0, 20)
      return text(found.length ? found.join('\n') : 'No diagrams yet.', { structuredContent: { names: found } })
    }),
  )

  server.registerTool(
    'get_visual',
    {
      title: 'Open a saved diagram',
      description: "A saved diagram's full scene, by the name list_visuals gives, to change it and draw it again.",
      inputSchema: z.object({ name: z.string() }),
    },
    logged(s, 'get_visual', ({ name }: { name: string }) => {
      const file = join(visuals, `${slug(name)}.json`)
      if (!existsSync(file)) return text(`No diagram named ${name}; list_visuals shows the ones there are.`, { isError: true })
      return text(readFileSync(file, 'utf8'))
    }),
  )

  server.registerTool(
    'calculate',
    {
      title: 'Work out a saved calculator',
      description:
        "Exact results from a saved calculator for the learner's own numbers, without drawing anything: the " +
        'same formulas and the same numbers as the calculator shows. Use it whenever the learner gives numbers ' +
        '(a monthly amount, a rate, years, tries); never work them out yourself. inputs maps input names (as ' +
        'get_visual shows them) to numbers; anything left out keeps its starting value.',
      inputSchema: z.object({ name: z.string(), inputs: z.record(z.string(), z.number()).optional() }),
    },
    logged(s, 'calculate', ({ name, inputs = {} }: { name: string; inputs?: Record<string, number> }) => {
      const file = join(visuals, `${slug(name)}.json`)
      if (!existsSync(file)) return text(`No diagram named ${name}; list_visuals shows the ones there are.`, { isError: true })
      const r = results(JSON.parse(readFileSync(file, 'utf8')) as Scene, inputs)
      if (!r.results.length) return text(`${name} has no results to work out (no result cards).`, { isError: true })
      return text(resultsText(r), { structuredContent: { results: r.results, inputs: r.inputs, table: r.table, refused: r.refused } })
    }),
  )

  server.registerResource('scene-schema', 'aurora://scene-schema', { title: 'Scene schema', description: 'The JSON Schema every scene follows; read it when a template does not show a field.', mimeType: 'application/json' }, async (uri) => ({
    contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify(schema) }],
  }))

  registerAppResource(server, 'Aurora player', PLAYER, { description: 'Plays a scene inside the chat.' }, async () => ({
    contents: [{ uri: PLAYER, mimeType: RESOURCE_MIME_TYPE, text: readFileSync(join(s.dist, 'view.html'), 'utf8') }],
  }))

  return server
}
