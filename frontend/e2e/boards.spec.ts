// Boards (M1): build a board by hand, and it survives a reload.
import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

const axeSource = readFileSync('node_modules/axe-core/axe.min.js', 'utf8')
async function violations(page: Page) {
  await page.evaluate(axeSource)
  return page.evaluate(async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const r = await (window as any).axe.run(document, { resultTypes: ['violations'] })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return r.violations.map((v: any) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n: any) => n.target.join(' ')).join(', ')}`)
  })
}

async function backendUp(page: Page) {
  return page.request.get('/health').then((r) => r.ok()).catch(() => false)
}

test('a board built by hand (note, scene, moved, resized, undone) survives a reload', async ({ page }) => {
  test.skip(!(await backendUp(page)), 'needs the backend')
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/#/boards')
  await page.getByRole('button', { name: 'New board' }).click()
  await expect(page).toHaveURL(/#\/board\//)
  const boardUrl = page.url()

  await page.getByLabel('Board title').fill('E2E board')
  await page.getByRole('button', { name: 'Note' }).click()
  const note = page.getByRole('group', { name: /^Note/ })
  await expect(note).toBeVisible()
  await note.getByLabel('Note text').click()
  await page.keyboard.type('Photosynthesis makes sugar from light.')

  await page.getByRole('button', { name: 'Scene' }).click()
  await page.getByRole('dialog', { name: 'Add a scene' }).getByRole('button', { name: 'DNS lookup' }).click()
  const scene = page.getByRole('group', { name: /^Scene/ })
  await expect(scene.getByRole('toolbar', { name: 'Lesson controls' })).toBeVisible()
  await page.waitForTimeout(700) // the view glides to the new block first
  await page.getByRole('button', { name: 'Show everything' }).click()
  await page.waitForTimeout(500)

  // move the note by its strip, then undo and redo the move
  const strip = note.locator('.block-drag')
  const before = await strip.boundingBox()
  await strip.hover()
  await page.mouse.down()
  await page.mouse.move(before!.x + before!.width / 2 + 160, before!.y + 14 + 120, { steps: 8 })
  await page.mouse.up()
  const moved = await strip.boundingBox()
  expect(Math.round(moved!.x - before!.x), JSON.stringify({ before, moved })).toBeGreaterThan(100)
  await page.locator('.react-flow__pane').click({ position: { x: 10, y: 400 } })
  await page.keyboard.press('Control+z')
  await expect.poll(async () => Math.round((await strip.boundingBox())!.x - before!.x)).toBeLessThan(10)
  await page.keyboard.press('Control+Shift+z')
  await expect.poll(async () => Math.round((await strip.boundingBox())!.x - before!.x)).toBeGreaterThan(100)

  // resize the note by its corner handle
  await strip.click()
  const box = await note.boundingBox()
  const corner = note.locator('.react-flow__resize-control.handle.bottom.right')
  await corner.hover()
  await page.mouse.down()
  await page.mouse.move(box!.x + box!.width + 120, box!.y + box!.height + 60, { steps: 6 })
  await page.mouse.up()
  await expect.poll(async () => Math.round((await note.boundingBox())!.width - box!.width)).toBeGreaterThan(60)

  await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible({ timeout: 10_000 })
  await page.goto(boardUrl)
  await page.reload()
  await expect(page.getByLabel('Board title')).toHaveValue('E2E board')
  await expect(page.getByRole('group', { name: /^Note/ }).getByLabel('Note text')).toContainText('Photosynthesis makes sugar')
  await expect(page.getByRole('group', { name: /^Scene/ })).toBeVisible()
  const stored = await (await page.request.get(`/api/boards/${boardUrl.split('/board/')[1]}`)).json()
  const savedNote = stored.doc.blocks.find((b: { type: string }) => b.type === 'note')
  expect(savedNote.w).toBeGreaterThan(480) // the resize was saved (default width 420)

  expect(await violations(page), 'board page').toEqual([])

  // the home lists it; delete it to leave no trace
  await page.goto('/#/boards')
  await expect(page.getByRole('heading', { name: 'Boards' })).toBeVisible()
  expect(await violations(page), 'boards home').toEqual([])
  const card = page.getByRole('listitem').filter({ hasText: 'E2E board' })
  await expect(card).toContainText('2 blocks')
  page.once('dialog', (d) => void d.accept())
  await card.getByRole('button', { name: /Delete E2E board/ }).click()
  await expect(card).toHaveCount(0)
  expect(errors).toEqual([])
})

test('asking on a board: the answer streams into a note, a quiz lands beside it, the tutor tidies, one undo removes it all', async ({ page }) => {
  test.skip(!(await backendUp(page)), 'needs the backend')
  // a scripted tutor: the real socket is replaced, so no model quota is used
  await page.routeWebSocket('**/ws', (ws) => {
    ws.onMessage((raw) => {
      const msg = JSON.parse(String(raw))
      expect(msg.board_id).toBeTruthy()
      const send = (e: object) => ws.send(JSON.stringify(e))
      send({ type: 'board_context', seen: [] })
      send({ type: 'status', text: 'Thinking…' })
      for (const t of ['Light ', 'scatters off ', 'air molecules; ', '**blue** scatters most.']) send({ type: 'token', text: t })
      send({ type: 'card', card: { id: 'c1', kind: 'quiz', mode: 'choice', topic: 'Sky', question: 'Which colour scatters most?', options: ['Red', 'Blue', 'Green', 'Yellow'], correct_index: 1, explanation: 'Short waves scatter more.', key_points: ['short wavelengths'] } })
      send({ type: 'board_ops', snapshot: false, ops: [{ op: 'add_note', id: 't_sum1', text: 'Summary: shorter wavelengths scatter more.', near: null }] })
      send({ type: 'message_done', message_id: 'm1', provider: 'test', model: 'test', fallback_used: false })
    })
  })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/#/boards')
  await page.getByRole('button', { name: 'New board' }).click()
  await expect(page).toHaveURL(/#\/board\//)
  const boardUrl = page.url()

  await expect(page.getByLabel('Board title')).toBeVisible()
  await page.keyboard.press('/') // the shortcut opens the command bar
  await page.getByRole('textbox', { name: 'Ask the tutor' }).fill('Why is the sky blue?')
  await page.keyboard.press('Enter')

  await expect(page.getByRole('group', { name: /^Note: Why is the sky blue/ })).toBeVisible()
  const answer = page.getByRole('group', { name: /^Note: Light scatters/ })
  await expect(answer).toContainText('blue scatters most')
  await expect(page.getByRole('group', { name: /^Quiz/ })).toContainText('Which colour scatters most?')
  await expect(page.getByRole('group', { name: /^Note: Summary/ })).toBeVisible()
  await expect(page.locator('.react-flow__edge-text', { hasText: 'answers' })).toBeVisible()
  await expect(page.locator('.react-flow__edge-text', { hasText: 'quiz for' })).toBeVisible()

  // the quiz works in place
  await page.getByRole('group', { name: /^Quiz/ }).getByRole('button', { name: /^B/ }).click()
  await expect(page.getByRole('group', { name: /^Quiz/ })).toContainText('Correct')

  // one undo removes the whole turn (the quiz answer above was its own step)
  await page.locator('.react-flow__pane').click({ position: { x: 5, y: 300 } })
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+z')
  await expect(page.locator('.react-flow__node')).toHaveCount(0)
  await page.keyboard.press('Control+Shift+z')
  await expect(page.locator('.react-flow__node')).toHaveCount(4)

  await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible({ timeout: 10_000 })
  await page.goto(boardUrl)
  await page.reload()
  await expect(page.getByRole('group', { name: /^Note: Light scatters/ })).toBeVisible()
  expect(await violations(page), 'board after a turn').toEqual([])
  await page.request.delete(`/api/boards/${boardUrl.split('/board/')[1]}`)
})
