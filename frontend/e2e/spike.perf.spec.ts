// M0 measurement, run on demand:  PERF=1 npx playwright test spike.perf --headed
import { expect, test } from '@playwright/test'

test.skip(!process.env.PERF, 'set PERF=1 to measure')
test.setTimeout(120_000)

type Stats = { fps: number; p95: number; worst: number; long: number }

async function measure(page: import('@playwright/test').Page, zoom: number): Promise<Stats> {
  return page.evaluate(async (z) => {
    const flow = (window as any).__flow
    const times: number[] = []
    let last = performance.now()
    const start = last
    await new Promise<void>((done) => {
      const tick = (now: number) => {
        times.push(now - last)
        last = now
        const t = (now - start) / 3000
        // pan across the whole grid and back, like dragging around the board
        flow.setViewport({ x: -Math.sin(t * Math.PI) * 2200 * z, y: -Math.sin(t * Math.PI * 2) * 400 * z, zoom: z })
        if (now - start < 3000) requestAnimationFrame(tick)
        else done()
      }
      requestAnimationFrame(tick)
    })
    times.shift()
    const sorted = [...times].sort((a, b) => a - b)
    return {
      fps: Math.round(times.length / 3),
      p95: Math.round(sorted[Math.floor(sorted.length * 0.95)]),
      worst: Math.round(sorted[sorted.length - 1]),
      long: times.filter((t) => t > 50).length,
    }
  }, zoom)
}

for (const mode of ['smart', 'live'] as const) {
  test(`pan and zoom with ten scenes: ${mode}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/#/spike?mode=${mode}`)
    await expect(page.locator('.react-flow__node')).not.toHaveCount(0)
    await page.evaluate(() => (window as any).__flow.setViewport({ x: 0, y: 0, zoom: 1 }))
    await page.waitForTimeout(3000) // scenes mount and take their still pictures
    const near = await measure(page, 1)
    await page.evaluate(() => (window as any).__flow.setViewport({ x: 0, y: 0, zoom: 1 }))
    await page.evaluate(() => { for (const id of Array.from({ length: 10 }, (_, i) => `s${i}`)) (window as any).__flow.setCenter(700 * (Number(id.slice(1)) % 4) + 320, 620 * Math.floor(Number(id.slice(1)) / 4) + 270, { zoom: 1 }) })
    await page.waitForTimeout(500)
    const far = await measure(page, 0.3)
    const live = await page.locator('.spike-scene').count()
    const stills = await page.locator('.spike-still').count()
    const heap = await page.evaluate(() => Math.round(((performance as any).memory?.usedJSHeapSize ?? 0) / 1048576))
    // worst case: every lesson playing (voices muted) while panning near
    await page.evaluate(() => (window as any).__flow.setViewport({ x: 0, y: 0, zoom: 0.6 }))
    await page.waitForTimeout(1500)
    await page.evaluate(() => {
      document.querySelectorAll<HTMLButtonElement>('button[aria-label="Narration voice on"]').forEach((b) => b.click())
      document.querySelectorAll<HTMLButtonElement>('button[aria-label="Play"]').forEach((b) => b.click())
      document.querySelectorAll<HTMLButtonElement>('.actions button').forEach((b) => { if (b.textContent === 'Start') b.click() })
    })
    await page.waitForTimeout(500)
    const running = await page.locator('button[aria-label="Pause"]').count()
    const playing = { ...(await measure(page, 0.6)), lessonsPlaying: running }
    console.log(JSON.stringify({ mode, near, far, playing, livePlayersAtFar: live, stillsAtFar: stills, heapMB: heap }))
    if (mode === 'smart') expect(stills).toBeGreaterThan(0)
  })
}
