import { Client, InMemoryTransport } from '@modelcontextprotocol/client'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { beforeAll, expect, test } from 'vitest'
import { createServer, slug, type Settings } from '../src/server'

const dist = resolve(__dirname, '../dist')
beforeAll(() => {
  if (!existsSync(join(dist, 'view.html'))) execFileSync('node', ['scripts/build.mjs'], { cwd: resolve(__dirname, '..') })
}, 120_000)

async function connect() {
  const home = mkdtempSync(join(tmpdir(), 'aurora-'))
  const s: Settings = { home, log: join(home, 'calls.jsonl'), dist, voice: false, voiceBudgetMs: 0 }
  const [a, b] = InMemoryTransport.createLinkedPair()
  await createServer(s).connect(a)
  const client = new Client({ name: 'test', version: '1' })
  await client.connect(b)
  return { client, s }
}
const textOf = (r: { content: unknown }) => (r.content as { text: string }[])[0].text

test('the tools, the schema and the in-chat player are offered', async () => {
  const { client } = await connect()
  const tools = (await client.listTools()).tools
  expect(tools.map((t) => t.name).sort()).toEqual(['calculate', 'draw_scene', 'get_template', 'get_visual', 'list_visuals'])
  expect(JSON.stringify(tools.find((t) => t.name === 'draw_scene')?._meta)).toContain('ui://aurora/player.html')
  const player = await client.readResource({ uri: 'ui://aurora/player.html' })
  expect((player.contents[0] as { text: string }).text).toContain('<div id="root">')
  const schema = await client.readResource({ uri: 'aurora://scene-schema' })
  expect((schema.contents[0] as { text: string }).text).toContain('"$schema"')
})

test('a template drawn as it is becomes a playable file, listed and reopened by name', async () => {
  const { client, s } = await connect()
  const scene = JSON.parse(textOf(await client.callTool({ name: 'get_template', arguments: { kind: 'lesson' } })))
  const drawn = await client.callTool({ name: 'draw_scene', arguments: { scene } })
  expect(drawn.isError).toBeFalsy()
  const file = (drawn.structuredContent as { file: string }).file
  const page = readFileSync(file, 'utf8')
  expect(page).toContain(scene.metadata.title.replace(/'/g, '&#39;').slice(0, 20)) // the title went in
  expect(page).not.toContain('__TUTOR_PAYLOAD__')
  const name = slug(scene.metadata.title)
  expect(textOf(await client.callTool({ name: 'list_visuals', arguments: { query: 'dns' } }))).toContain(name)
  const again = JSON.parse(textOf(await client.callTool({ name: 'get_visual', arguments: { name } })))
  expect(again.metadata.title).toBe(scene.metadata.title)
  const log = readFileSync(s.log, 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  expect(log.map((e) => e.tool)).toEqual(['get_template', 'draw_scene', 'list_visuals', 'get_visual'])
  expect(log[1].result.file).toBe(file)
})

test('a broken scene is not saved and says what to fix, so Claude can retry', async () => {
  const { client, s } = await connect()
  const scene = JSON.parse(textOf(await client.callTool({ name: 'get_template', arguments: { kind: 'lesson' } })))
  scene.elements.push({ id: 'ghost', type: 'entity' })
  scene.timeline.steps = scene.timeline.steps.slice(0, 1)
  const refused = await client.callTool({ name: 'draw_scene', arguments: { scene } })
  expect(refused.isError).toBe(true)
  const text = textOf(refused)
  expect(text).toMatch(/^Nothing was saved; fix these and call draw_scene again:\n1\. /)
  expect(text).toContain("must have required property 'label'")
  expect(text).not.toMatch(/(elements\[\d+\]): \1:/) // a place named once, not twice
  expect(existsSync(join(s.home, 'visuals'))).toBe(false)
  const log = readFileSync(s.log, 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  expect(log.at(-1).error).toContain('Nothing was saved')
})

test('a lesson of one step is refused like the app refuses it', async () => {
  const { client } = await connect()
  const scene = JSON.parse(textOf(await client.callTool({ name: 'get_template', arguments: { kind: 'lesson' } })))
  scene.timeline.steps = scene.timeline.steps.slice(0, 1)
  const refused = await client.callTool({ name: 'draw_scene', arguments: { scene } })
  expect(refused.isError).toBe(true)
  expect(textOf(refused)).toContain('at least 3 steps')
})

test('a calculator says its exact results in words, and calculate works out new numbers without drawing', async () => {
  const { client } = await connect()
  const scene = JSON.parse(textOf(await client.callTool({ name: 'get_template', arguments: { kind: 'calculator' } })))
  const drawn = textOf(await client.callTool({ name: 'draw_scene', arguments: { scene } }))
  expect(drawn).toContain('It grows to: ₹11,61,695') // 5,000 a month at 12% for 10 years
  expect(drawn).toContain('Year | Value')
  const name = slug(scene.metadata.title)
  const worked = await client.callTool({ name: 'calculate', arguments: { name, inputs: { m: 10000, r: 14, y: 20 } } })
  expect(worked.isError).toBeFalsy()
  expect(textOf(worked)).toContain('You invest: ₹24,00,000')
  expect(textOf(worked)).toContain('It grows to: ₹1,31,63,463') // checked by hand: 13,163,462.75
  const wrong = await client.callTool({ name: 'calculate', arguments: { name, inputs: { fv: 5 } } })
  expect(textOf(wrong)).toContain('calculated, not an input')
})

test('a natural process comes as a flat diagram of figures, never servers', async () => {
  const { client } = await connect()
  const scene = JSON.parse(textOf(await client.callTool({ name: 'get_template', arguments: { kind: 'process' } })))
  expect(scene.stage.projection).toBe('flat')
  expect(scene.elements.every((e: { variant: string }) => e.variant === 'figure')).toBe(true)
  expect((await client.callTool({ name: 'draw_scene', arguments: { scene } })).isError).toBeFalsy()
})
