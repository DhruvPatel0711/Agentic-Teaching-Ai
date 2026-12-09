// End to end, in a real browser, on the production build, with the real backend running.
// Chat answers that need a language model are not part of this file (they depend on free-tier
// quota); everything else a learner can do is: home, gallery, every scene, the player, the turnable
// stage, full screen, materials, profile, themes, phone layout, and an accessibility sweep.
import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

const axeSource = readFileSync('node_modules/axe-core/axe.min.js', 'utf8')

test.beforeEach(async ({ page }) => {
  const problems: string[] = []
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error' && !/microphone|Failed to load resource/.test(m.text())) problems.push(`console: ${m.text()}`)
  })
  ;(page as unknown as { problems: string[] }).problems = problems
})
test.afterEach(async ({ page }) => {
  expect((page as unknown as { problems: string[] }).problems).toEqual([])
})

const backendUp = async (page: Page) => (await page.request.get('/health').catch(() => null))?.ok() ?? false

async function violations(page: Page) {
  await page.evaluate(axeSource)
  return page.evaluate(async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const r = await (window as any).axe.run(document, { resultTypes: ['violations'] })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return r.violations.map((v: any) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n: any) => n.target.join(' ')).join(', ')}`)
  })
}

test('home: a question, four things to try, and a working graph that answers to its inputs', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'What would you like to understand?' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Merge sort/ })).toBeVisible()
  const equation = page.locator('.preview .katex annotation')
  await expect(equation).toContainText('x^2 - 2x - 3')
  await page.locator('.preview input[type=number]').first().fill('2') // a = 2
  await expect(equation).toContainText('2x^2')
})

test('the gallery lists every scene, and every scene opens and draws without errors', async ({ page }) => {
  await page.goto('/#/gallery')
  const hrefs = await page.locator('.gallery a[href^="#/lab"]').evaluateAll((as) => as.map((a) => a.getAttribute('href')!))
  expect(hrefs.length).toBeGreaterThanOrEqual(10)
  for (const href of hrefs) {
    await page.goto('/' + href)
    await expect(page.locator('.lab h1')).toBeVisible()
    await expect(page.locator('.lab svg').first()).toBeVisible()
  }
})

test('every lesson plays from its first scene to its last with Next, and the numbers move', async ({ page }) => {
  for (const name of ['dns', 'balancer', 'latency', 'mixed']) {
    await page.goto(`/#/lab/${name}`)
    const next = page.getByRole('button', { name: 'Next', exact: true })
    let guard = 0
    while (await next.isEnabled()) {
      await next.click()
      if (++guard > 12) throw new Error(`${name} never ends`)
    }
    await expect(page.locator('.explain .step-count')).toContainText(/Step (\d+) of \1/)
  }
})

test('the player: guided mode reads on its own, pause stops it, speed and captions and keys work', async ({ page }) => {
  await page.goto('/#/lab/dns')
  const voice = page.getByRole('button', { name: /Narration voice/ })
  if (await voice.count()) if ((await voice.getAttribute('aria-pressed')) === 'true') await voice.click() // silent: timed by reading
  await page.getByLabel('Speed').selectOption('2')
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(page.locator('.explain .step-count')).toContainText('Step 2 of 6', { timeout: 20_000 })
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  const where = await page.locator('.explain .step-count').textContent()
  await page.waitForTimeout(3000)
  expect(await page.locator('.explain .step-count').textContent()).toBe(where) // paused: it stays
  await page.getByRole('button', { name: 'Captions' }).click()
  await expect(page.locator('.captions')).toBeVisible()
  await page.locator('svg.scene').focus() // Space on a focused button presses that button, as it should
  await page.keyboard.press('Space')
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
  await page.keyboard.press('Space')
  await page.getByRole('button', { name: 'Start the lesson again' }).click()
  await expect(page.locator('.explain .step-count')).toContainText('Step 1 of 6')
})

test('the stage turns like a 3D object: dragging changes the picture, the wheel zooms, reset restores it', async ({ page }) => {
  await page.goto('/#/lab/dns')
  await page.getByRole('button', { name: 'Go to step 5' }).click()
  await page.waitForTimeout(1200) // the step's own camera move
  const stage = page.locator('.stage3d')
  const box = (await stage.boundingBox())!
  const before = await stage.screenshot()
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.5 + 180, box.y + box.height * 0.5 + 10, { steps: 8 })
  await page.mouse.up()
  await expect(page.getByRole('button', { name: 'Reset view' })).toBeVisible()
  const turned = await stage.screenshot()
  expect(Buffer.compare(before, turned)).not.toBe(0)
  await page.mouse.wheel(0, -400)
  const zoomed = await stage.screenshot()
  expect(Buffer.compare(turned, zoomed)).not.toBe(0)
  await page.getByRole('button', { name: 'Reset view' }).click()
  await page.waitForTimeout(300)
  await expect(page.getByRole('button', { name: 'Reset view' })).toBeHidden()
})

test('full screen takes the whole stage with its controls, and leaves again', async ({ page }) => {
  await page.goto('/#/lab/dns')
  await page.getByRole('button', { name: 'Full screen' }).click()
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true)
  await expect(page.getByRole('toolbar', { name: 'Lesson controls' })).toBeVisible()
  const h = await page.evaluate(() => document.fullscreenElement!.getBoundingClientRect().height)
  expect(h).toBeGreaterThanOrEqual(page.viewportSize()!.height - 2)
  await page.getByRole('button', { name: 'Leave full screen' }).click()
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(false)
})

test('interactive scenes: sliders move the equation and roots; a sort runs to the end; a prediction is scored', async ({ page }) => {
  await page.goto('/#/lab/quadratic')
  await page.getByLabel(/^c/).first().fill('5') // x² − 2x + 5 has no real roots
  await expect(page.getByLabel('Root 1: —')).toBeVisible()

  await page.goto('/#/lab/sorting')
  await page.getByLabel('Speed').selectOption('4')
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  await expect(page.getByRole('group', { name: /List now: 1, 2, 3, 5, 7, 8, 9/ })).toBeVisible({ timeout: 30_000 })
  await page.getByLabel('Algorithm').selectOption('merge')
  await expect(page.getByRole('region', { name: 'Call stack' })).toBeVisible()

  await page.goto('/#/lab/dijkstra')
  await page.getByLabel(/Predict which node/).check()
  for (let i = 0; i < 40 && !(await page.getByRole('group', { name: 'Prediction' }).count()); i++) await page.getByRole('button', { name: /Step/ }).click()
  await page.getByRole('group', { name: 'Prediction' }).getByRole('button').first().click()
  await expect(page.getByRole('status').filter({ hasText: /Correct|Not quite/ })).toBeVisible()
})

test('the queue lab runs a real simulation: overload fills the line and saturates the server', async ({ page }) => {
  await page.goto('/#/lab')
  await page.getByLabel('Scenario').selectOption({ label: 'Overload' })
  await page.getByLabel('Speed').selectOption('10')
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: /Saturated|Busy/ }).first()).toBeVisible({ timeout: 30_000 })
})

test('profile: edits are saved on the computer, survive a reload, and can be undone', async ({ page }) => {
  test.skip(!(await backendUp(page)), 'needs the backend')
  await page.goto('/#/profile')
  const goals = page.getByLabel('What I want to learn')
  const original = await goals.inputValue()
  await goals.fill('end to end check')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('What I want to learn')).toHaveValue('end to end check')
  await page.getByLabel('What I want to learn').fill(original)
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible()
})

test('materials belong to one chat: add, ready, remove from the chat, delete from the library', async ({ page }) => {
  test.skip(!(await backendUp(page)), 'needs the backend')
  // files left by an earlier run that stopped half way would match the names below
  for (const d of await (await page.request.get('/api/documents')).json()) if (String(d.title).startsWith('e2e-')) await page.request.delete(`/api/documents/${d.id}`)
  await page.goto('/')
  await page.getByRole('button', { name: 'Add' }).click()
  await page.getByRole('menuitem', { name: /^Materials/ }).click()
  const panel = page.getByRole('dialog', { name: 'Materials for this chat' })
  await panel.locator('input[type=file]').setInputFiles({ name: 'e2e-notes.txt', mimeType: 'text/plain', buffer: Buffer.from('The e2e check note. Photosynthesis happens in chloroplasts.\n'.repeat(20)) })
  const row = panel.getByRole('list', { name: 'Materials in this chat' }).locator('li', { hasText: 'e2e-notes.txt' })
  await expect(row).toBeVisible()
  await expect(row.locator('.doc-status')).toHaveText(/parts/, { timeout: 90_000 })
  await row.getByRole('button', { name: /Remove .* from this chat/ }).click()
  await expect(row).toHaveCount(0)
  const library = panel.getByRole('list', { name: 'Library' }).locator('li', { hasText: 'e2e-notes.txt' }).first()
  await expect(library).toBeVisible() // removed from the chat, still in the library
  page.once('dialog', (d) => void d.accept())
  await library.getByRole('button', { name: /Delete .* for good/ }).click()
  await expect(library).toHaveCount(0)
})

test('a saved conversation reopens with its lesson as a working player', async ({ page }) => {
  test.skip(!(await backendUp(page)), 'needs the backend')
  await page.goto('/')
  const list = page.getByRole('group', { name: 'Chats' })
  await expect(list).toBeVisible()
  await page.waitForTimeout(500) // the list loads after the page
  const withLesson = list.getByRole('link', { name: /^Show me how/ })
  test.skip((await withLesson.count()) === 0, 'no saved lesson yet')
  await withLesson.first().click()
  await expect(page.getByRole('toolbar', { name: 'Lesson controls' }).first()).toBeVisible()
  const toolbar = page.getByRole('toolbar', { name: 'Lesson controls' }).first()
  const next = toolbar.getByRole('button', { name: 'Next', exact: true })
  test.skip(await next.isDisabled(), 'that saved lesson has a single step')
  await next.click()
  await expect(page.locator('.explain .step-count').first()).toContainText('Step 2')
})

test('the dark theme and the phone layout both hold together', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('tutor-theme', 'dark'))
  await page.reload()
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  const [r] = bg.match(/\d+/g)!.map(Number)
  expect(r).toBeLessThan(60)
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Open the menu' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)
  await page.getByRole('button', { name: 'Open the menu' }).click()
  await expect(page.getByRole('link', { name: 'New chat' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.goto('/#/lab/dns')
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)
  await page.evaluate(() => localStorage.removeItem('tutor-theme'))
})

test('no accessibility violations a browser can find (including colour contrast) on the main pages, in both themes', async ({ page }) => {
  for (const theme of ['light', 'dark']) {
    await page.goto('/')
    await page.evaluate((t) => localStorage.setItem('tutor-theme', t), theme)
    for (const path of ['/', '/#/gallery', '/#/lab/dns', '/#/lab/sorting', '/#/lab/quadratic', '/#/lab/line', '/#/profile', '/#/library']) {
      await page.goto(path)
      await page.reload()
      await page.waitForTimeout(400)
      expect(await violations(page), `${theme} ${path}`).toEqual([])
    }
  }
  await page.evaluate(() => localStorage.removeItem('tutor-theme'))
})

test('a scene can be saved as a picture and shared as one offline web page that plays', async ({ page }, info) => {
  test.skip(!(await backendUp(page)), 'needs the backend')
  await page.goto('/#/lab/dns')
  // the picture
  const png = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save picture' }).click()
  const picture = await png
  const pngPath = info.outputPath('stage.png')
  await picture.saveAs(pngPath)
  const head = (await import('node:fs')).readFileSync(pngPath).subarray(0, 4)
  expect([...head]).toEqual([0x89, 0x50, 0x4e, 0x47])
  // the web page
  const html = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Share as a web page' }).click()
  const shared = await html
  const htmlPath = info.outputPath('shared.html')
  await shared.saveAs(htmlPath)

  const offline = await page.context().newPage()
  const requests: string[] = []
  const errors: string[] = []
  offline.on('request', (r) => requests.push(r.url()))
  offline.on('pageerror', (e) => errors.push(e.message))
  await offline.goto('file:///' + htmlPath.replaceAll('\\', '/'))
  await expect(offline.getByRole('heading', { level: 1 })).toContainText(/DNS/i)
  await expect(offline.getByRole('toolbar', { name: 'Lesson controls' })).toBeVisible()
  await offline.getByRole('button', { name: 'Next', exact: true }).click()
  await expect(offline.getByText(/Step 2 of/)).toBeVisible()
  expect(requests.filter((u) => !u.startsWith('file:') && !u.startsWith('data:'))).toEqual([])
  expect(errors).toEqual([])
})

test('the library lists materials with the chats using them, and the voice picker offers the natural voice', async ({ page }) => {
  test.skip(!(await backendUp(page)), 'needs the backend')
  await page.goto('/#/library')
  await expect(page.getByRole('heading', { name: 'Materials library' })).toBeVisible()
  await expect(page.getByRole('list', { name: 'Materials' }).or(page.getByText('Nothing uploaded yet'))).toBeVisible()
  const status = await (await page.request.get('/api/tts/status')).json()
  await page.goto('/#/lab/dns')
  if (status.available) {
    const pick = page.getByLabel('Voice')
    await expect(pick).toBeVisible()
    expect(await pick.locator('option').allTextContents()).toContain('Browser voice')
  } else {
    await expect(page.getByLabel('Voice')).toHaveCount(0)
  }
})

test('pictures can be attached to a message and taken off again, and a bad file type is refused', async ({ page }) => {
  await page.goto('/')
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
  await page.locator('input[aria-label="Attach files"]').setInputFiles({ name: 'p.png', mimeType: 'image/png', buffer: png })
  await expect(page.getByRole('button', { name: 'Draw on picture 1' })).toBeVisible()
  await page.getByRole('button', { name: 'Remove picture 1' }).click()
  await expect(page.getByRole('button', { name: 'Draw on picture 1' })).toHaveCount(0)
  // any other file is read into the chat's materials; one that cannot be read says why
  if (!(await backendUp(page))) return
  await page.locator('input[aria-label="Attach files"]').setInputFiles({ name: 'tool.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ') })
  await expect(page.getByRole('list', { name: 'Attached' }).getByRole('alert')).toContainText('.exe files cannot be read')
  await expect(page).toHaveURL(/#\/c\//) // the file made the chat, so it has an address
})
