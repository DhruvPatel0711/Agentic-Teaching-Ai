// Benchmarks A to F (research Phase 6). Run with:  npm run bench
// They run in jsdom (no real painting), so they measure our code (validate, state, React
// render, SVG element counts), not browser frame rate. Frame stability needs a real browser.
import { act, render } from '@testing-library/react'
import type { Scene } from '../engine/schema/types.generated'
import { SimulationRunner } from '../engine/simulation/runner'
import { validateScene } from '../engine/validate/validate'
import { VariableStore } from '../engine/variables/store'
import { Chart } from '../lab/Panels'
import { SceneView, type PacketSource } from '../lab/SceneView'
import queueing from '../fixtures/scenes/queueing-poc.json'

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env
const run = env?.BENCH ? describe : describe.skip
const none: PacketSource = { subscribe: () => () => {} }
const rows: string[] = []

function ms<T>(f: () => T): [T, number] {
  const t = performance.now()
  const r = f()
  return [r, performance.now() - t]
}

function grid(n: number, connected: boolean): Scene {
  const side = Math.ceil(Math.sqrt(n))
  const elements = Array.from({ length: n }, (_, i) => ({
    id: `e${i}`, type: 'entity' as const, variant: 'block' as const, label: `Node ${i}`,
    position: { x: (i % side) * 3, y: Math.floor(i / side) * 3 },
  }))
  const relations = connected
    ? Array.from({ length: n - 1 }, (_, i) => ({ id: `r${i}`, source: `e${i}`, target: `e${i + 1}`, direction: 'directed' as const }))
    : []
  return {
    schemaVersion: '1.0.0', metadata: { title: 'Bench' }, stage: { projection: 'isometric', grid: true },
    variables: [], elements, relations,
  } as unknown as Scene
}

function report(name: string, fields: Record<string, string | number>) {
  rows.push(`| ${name} | ` + Object.values(fields).join(' | ') + ' |')
}

run('benchmarks', () => {
  afterAll(() => console.log('\n| Scene | ' + 'what | validate ms | first render ms | re-render ms | SVG nodes |\n' + rows.join('\n')))

  for (const [name, n, connected] of [['A', 20, false], ['B', 100, false], ['C', 200, true]] as const) {
    test(`${name}: ${n} elements`, () => {
      const scene = grid(n, connected)
      const [res, vMs] = ms(() => validateScene(scene))
      expect(res.ok).toBe(true)
      const store = new VariableStore([])
      let view!: ReturnType<typeof render>
      const [, first] = ms(() => { view = render(<SceneView scene={scene} store={store} packets={none} />) })
      const [, again] = ms(() => view.rerender(<SceneView scene={scene} store={store} packets={none} highlight={{ ids: new Set(['e1']), effect: 'outline' }} />))
      report(name, { what: `${n} elements${connected ? ' + connectors' : ''}`, v: vMs.toFixed(1), f: first.toFixed(1), r: again.toFixed(1), n: view.container.querySelectorAll('*').length })
    })
  }

  test('D: 500 packets requested at once', async () => {
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => setTimeout(() => f(performance.now()), 16))
    vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id))
    const scene = grid(2, true)
    const store = new VariableStore([])
    let send!: (ids: string[]) => void
    const src: PacketSource = { subscribe: (s) => { send = s; return () => {} } }
    const view = render(<SceneView scene={scene} store={store} packets={src} />)
    const [, t] = ms(() => act(() => send(Array.from({ length: 500 }, () => 'r0'))))
    await act(() => new Promise((r) => setTimeout(r, 400)))
    const dots = view.container.querySelectorAll('.packet').length
    report('D', { what: '500 packets in one burst', v: '-', f: t.toFixed(1), r: '-', n: `${dots} dots on screen 400 ms later` })
    expect(dots).toBeGreaterThan(0) // they start within a second, not minutes later
    expect(dots).toBeLessThanOrEqual(60)
  })

  test('E: 1,000 crowd members (aggregate and repeated icons)', () => {
    for (const representation of ['aggregate', 'repeated-icons'] as const) {
      const scene = {
        schemaVersion: '1.0.0', metadata: { title: 'Bench' }, variables: [],
        elements: [{ id: 'c', type: 'crowd', label: 'Crowd', count: 1000, representation, position: { x: 0, y: 0 } }],
      } as unknown as Scene
      const [res] = ms(() => validateScene(scene))
      expect(res.ok).toBe(true)
      const [view, t] = ms(() => render(<SceneView scene={scene} store={new VariableStore([])} packets={none} />))
      report('E', { what: `1000 members, ${representation}`, v: '-', f: t.toFixed(1), r: '-', n: view.container.querySelectorAll('*').length })
      view.unmount()
    }
  })

  test('F: 5,000 chart observations', () => {
    const scene = structuredClone(queueing) as unknown as Scene
    const runner = new SimulationRunner(validateScene(scene).ok ? (scene as Scene) : scene)
    const chart = scene.overlays!.charts![0]
    const [, simMs] = ms(() => { for (let i = 0; i < 5000; i++) runner.step() })
    const [view, first] = ms(() => render(<Chart chart={chart} store={runner.store} />))
    const [, again] = ms(() => view.rerender(<Chart chart={{ ...chart }} store={runner.store} />))
    const history = runner.store.history(chart.series[0].variableRef).length
    report('F', { what: `${history} points; 5000 sim steps took ${simMs.toFixed(0)} ms (${(simMs / 5000).toFixed(3)} ms/step)`, v: '-', f: first.toFixed(1), r: again.toFixed(1), n: view.container.querySelectorAll('*').length })
  })
})
