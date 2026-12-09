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
  // boards left by an earlier run that stopped half way would match the names below
  for (const b of await (await page.request.get('/api/boards')).json()) if (String(b.title).startsWith('E2E')) await page.request.delete(`/api/boards/${b.id}`)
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

  await page.getByRole('button', { name: 'Visual', exact: true }).click()
  await page.getByRole('dialog', { name: 'Add a visual' }).getByRole('button', { name: 'DNS lookup', exact: true }).click()
  const scene = page.getByRole('group', { name: /^Visual/ })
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
  await expect(page.getByRole('group', { name: /^Visual/ })).toBeVisible()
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

test('asking on a board: question and answer are one block, a quiz lands beside it, the tutor tidies, one undo removes it all', async ({ page }) => {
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

  const answer = page.getByRole('group', { name: /^Note: Why is the sky blue/ })
  await expect(answer).toContainText('blue scatters most') // the question heads the block its answer streams into
  await expect(page.getByRole('group', { name: /^Quiz/ })).toContainText('Which colour scatters most?')
  await expect(page.getByRole('group', { name: /^Note: Summary/ })).toBeVisible()
  await expect(page.locator('.react-flow__edge-text', { hasText: 'answers' })).toHaveCount(0)
  await expect(page.locator('.react-flow__edge-text', { hasText: 'quiz for' })).toBeVisible()

  // the quiz works in place (bring the whole turn into view first: the quiz block is tall)
  await page.getByRole('button', { name: 'Show everything' }).click()
  await page.waitForTimeout(500)
  await page.getByRole('group', { name: /^Quiz/ }).getByRole('button', { name: /^B/ }).click()
  await expect(page.getByRole('group', { name: /^Quiz/ })).toContainText('Correct')

  // one undo removes the whole turn (the quiz answer above was its own step)
  await page.locator('.react-flow__pane').click({ position: { x: 5, y: 300 } })
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+z')
  await expect(page.locator('.react-flow__node')).toHaveCount(0)
  await page.keyboard.press('Control+Shift+z')
  await expect(page.locator('.react-flow__node')).toHaveCount(3)

  await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible({ timeout: 10_000 })
  await page.goto(boardUrl)
  await page.reload()
  await expect(page.getByRole('group', { name: /^Note: Why is the sky blue/ })).toContainText('blue scatters most')
  expect(await violations(page), 'board after a turn').toEqual([])
  await page.request.delete(`/api/boards/${boardUrl.split('/board/')[1]}`)
})

test('select text in an answer, one click puts it in the prompt, and it is sent as a quote with your words', async ({ page }) => {
  test.skip(!(await backendUp(page)), 'needs the backend')
  const sent: string[] = []
  await page.routeWebSocket('**/ws', (ws) => {
    ws.onMessage((raw) => {
      const msg = JSON.parse(String(raw))
      sent.push(msg.content)
      const send = (e: object) => ws.send(JSON.stringify(e))
      send({ type: 'token', text: sent.length === 1 ? 'Chlorophyll absorbs red and blue light and reflects green.' : 'Because green is reflected.' })
      send({ type: 'message_done', message_id: `m${sent.length}`, provider: 'test', model: 'test', fallback_used: false })
    })
  })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/#/boards')
  await page.getByRole('button', { name: 'New board' }).click()
  await expect(page.getByLabel('Board title')).toBeVisible()
  const boardId = page.url().split('/board/')[1]
  await page.keyboard.press('/')
  await page.getByRole('textbox', { name: 'Ask the tutor' }).fill('Why are leaves green?')
  await page.keyboard.press('Enter')
  const answer = page.getByRole('group', { name: /^Note: Why are leaves green/ })
  await expect(answer).toContainText('reflects green')

  // select a phrase in the answer: the button appears; one click and it is a quote in the prompt
  const para = answer.locator('.note-markdown p:not(.note-question)').first()
  await para.evaluate((el) => {
    const text = el.firstChild as Text
    const start = text.data.indexOf('reflects green')
    const r = document.createRange()
    r.setStart(text, start)
    r.setEnd(text, start + 'reflects green'.length)
    const sel = window.getSelection()!
    sel.removeAllRanges()
    sel.addRange(r)
    el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))
  })
  await page.getByRole('button', { name: 'Ask about this' }).click()
  await expect(page.locator('.quote-chip')).toContainText('reflects green')
  await page.getByRole('textbox', { name: 'Ask the tutor' }).fill('so why do we see green?')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('group', { name: /^Note: reflects green/ })).toContainText('Because green') // named by its quoted question
  expect(sent[1]).toBe('> reflects green\n\nso why do we see green?')

  // slash command adds a note; /find jumps; the outline lists every block
  await page.keyboard.press('/')
  await page.getByRole('textbox', { name: 'Ask the tutor' }).fill('/note Remember: chlorophyll')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('group', { name: /^Note: Remember: chlorophyll/ })).toBeVisible()
  await page.getByRole('button', { name: 'Outline' }).click()
  const outline = page.getByRole('navigation', { name: 'Outline' })
  await expect(outline.getByRole('button')).toHaveCount(4) // two turns, the note, the close button
  await outline.getByRole('button', { name: /Remember: chlorophyll/ }).click()
  await page.getByRole('button', { name: 'Close outline' }).click()

  // arrow keys move the selection between blocks
  await page.locator('.react-flow__pane').click({ position: { x: 5, y: 300 } })
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.board-block.is-selected')).toHaveCount(1)

  // moving around needs no scroll bars: drag empty space, or turn the wheel anywhere
  const view = () => page.locator('.react-flow__viewport').evaluate((el) => new DOMMatrix(getComputedStyle(el).transform))
  const empty = await page.evaluate(() => {
    for (let y = 200; y < 800; y += 40) for (let x = 100; x < 1300; x += 40) {
      if (document.elementFromPoint(x, y)?.classList.contains('react-flow__pane')) return { x, y }
    }
    return null
  })
  expect(empty).not.toBeNull()
  await page.waitForTimeout(300) // let the last glide finish, or the drag starts mid-animation
  const v0 = await view()
  await page.mouse.move(empty!.x, empty!.y)
  await page.mouse.down()
  await page.mouse.move(empty!.x + 150, empty!.y + 80, { steps: 6 })
  await page.mouse.up()
  const v1 = await view()
  expect(Math.round(v1.e - v0.e)).toBeGreaterThan(100)
  expect(v1.a).toBeCloseTo(v0.a) // a pan, not a zoom
  await page.mouse.wheel(0, 300)
  await expect.poll(async () => Math.round(v1.f - (await view()).f)).toBeGreaterThan(100)
  await expect(page.getByRole('img', { name: /Board map/ })).toBeVisible()

  // draw a connector from the first answer to the note, then name it
  const from = answer.locator('.react-flow__handle-right')
  const to = page.getByRole('group', { name: /^Note: Remember: chlorophyll/ }).locator('.react-flow__handle-left')
  await page.getByRole('button', { name: 'Show everything' }).click()
  await page.waitForTimeout(400)
  await answer.hover()
  await from.hover()
  await page.mouse.down()
  const target = await to.boundingBox()
  await page.mouse.move(target!.x + target!.width / 2, target!.y + target!.height / 2, { steps: 10 })
  await page.mouse.up()
  const editor = page.getByRole('dialog', { name: 'What this connector means' })
  await expect(editor).toBeVisible()
  await editor.getByRole('button', { name: 'example of' }).click()
  await expect(page.locator('.react-flow__edge-text', { hasText: 'example of' })).toBeVisible()

  expect(await violations(page), 'board with outline tools').toEqual([])
  await page.request.delete(`/api/boards/${boardId}`)
})

test('in chat too: select part of an answer and it lands in the message box as a quote', async ({ page }) => {
  await page.routeWebSocket('**/ws', (ws) => {
    ws.onMessage(() => {
      ws.send(JSON.stringify({ type: 'conversation', id: '00000000-0000-0000-0000-000000000001' }))
      ws.send(JSON.stringify({ type: 'token', text: 'Latency is the delay before data arrives.' }))
      ws.send(JSON.stringify({ type: 'message_done', message_id: 'm1', provider: 'test', model: 'test', fallback_used: false }))
    })
  })
  await page.goto('/')
  await page.getByLabel('Message').fill('What is latency?')
  await page.keyboard.press('Enter')
  const answer = page.locator('article.msg.assistant [data-askable] p').first()
  await expect(answer).toContainText('delay before data')
  await answer.evaluate((el) => {
    const text = el.firstChild as Text
    const start = text.data.indexOf('delay')
    const r = document.createRange()
    r.setStart(text, start)
    r.setEnd(text, start + 'delay before data'.length)
    window.getSelection()!.removeAllRanges()
    window.getSelection()!.addRange(r)
    el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))
  })
  await page.getByRole('button', { name: 'Ask about this' }).click()
  await expect(page.getByLabel('Message')).toHaveValue(/^> delay before data\n\n/)
  await expect(page.getByLabel('Message')).toBeFocused()
})

test('review, restore points and the offline board page', async ({ page }, info) => {
  test.skip(!(await backendUp(page)), 'needs the backend')
  test.setTimeout(150_000) // other runs may have left due cards to skip past
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const question = `E2E ${Date.now()}: which colour scatters most?` // unique, so cards left by other runs never match
  const quiz = { id: 'c1', kind: 'quiz', mode: 'choice', topic: 'E2E review', question, options: ['Red', 'Blue'], correct_index: 1, explanation: 'Short waves scatter more.', key_points: ['short'] }
  const b = await (await page.request.post('/api/boards', { data: { title: 'E2E history' } })).json()
  const doc = { blocks: [
    { id: 'n1', type: 'note', x: 0, y: 0, w: 360, h: 160, data: { text: 'First note', format: 'markdown' } },
    { id: 'q1', type: 'quiz', x: 420, y: 0, w: 460, h: 360, data: { card: quiz } },
  ], edges: [] }
  expect((await page.request.put(`/api/boards/${b.id}`, { data: { version: b.version, doc } })).ok()).toBe(true)

  // review: the quiz became a due card; the tutor offers it on a new chat; recall, reveal, rate
  // the card is made from the saved board in the background: wait until it is due
  await expect.poll(async () => JSON.stringify(await (await page.request.get('/api/review/due')).json()), { timeout: 20_000 }).toContain(question)
  await page.goto('/#/')
  await page.evaluate(() => localStorage.removeItem('tutor-review-asked'))
  await page.reload()
  await page.getByRole('button', { name: 'Yes, review' }).click()
  const card = page.getByRole('region', { name: 'Review card' })
  for (let i = 0; i < 50 && !(await card.textContent().catch(() => ''))?.includes(question); i++) {
    if (!(await card.count())) break
    await page.keyboard.press('Space')
    await page.keyboard.press('3') // skip other people's due cards with Good
  }
  await expect(card).toContainText(question)
  await page.getByRole('button', { name: /Show answer/ }).click()
  await expect(card).toContainText('Blue')
  await card.getByRole('button', { name: /^Good/ }).click()
  await expect(page.getByText(question)).toHaveCount(0)

  // restore points: save one, change the board, restore, then undo the restore
  await page.goto(`/#/board/${b.id}`)
  await expect(page.getByLabel('Board title')).toHaveValue('E2E history')
  await page.getByRole('button', { name: 'History' }).click()
  await page.getByRole('button', { name: 'Save a restore point now' }).click()
  await expect(page.getByRole('dialog', { name: 'Restore points' }).getByText('Saved by you')).toBeVisible()
  await page.getByRole('button', { name: 'History' }).click()
  await page.getByRole('group', { name: /^Note: First note/ }).locator('.block-drag').click()
  await page.keyboard.press('Delete') // no bin on blocks: the key, or the block menu
  await expect(page.getByRole('group', { name: /^Note: First note/ })).toHaveCount(0)
  await expect(page.getByRole('status').filter({ hasText: 'Block deleted' })).toBeVisible() // with Undo
  await page.getByRole('button', { name: 'History' }).click()
  page.once('dialog', (d) => void d.accept())
  await page.getByRole('dialog', { name: 'Restore points' }).getByRole('listitem').filter({ hasText: '2 blocks' }).first().getByRole('button', { name: 'Restore' }).click()
  await expect(page.getByRole('group', { name: /^Note: First note/ })).toBeVisible()

  // the whole board as one offline page
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export as a web page' }).click()
  const file = info.outputPath('board.html')
  await (await download).saveAs(file)
  const offline = await page.context().newPage()
  const requests: string[] = []
  offline.on('request', (r) => requests.push(r.url()))
  offline.on('pageerror', (e) => errors.push(`offline: ${e.message}`))
  await offline.goto('file:///' + file.replaceAll('\\', '/'))
  await expect(offline.getByText('First note')).toBeVisible()
  await expect(offline.getByText(question)).toBeVisible()
  expect(requests.filter((u) => !u.startsWith('file:') && !u.startsWith('data:'))).toEqual([])
  expect(errors).toEqual([])
  await page.request.delete(`/api/boards/${b.id}`)
})

test('a block menu on right-click; boards stay off phones; review works on a phone', async ({ page }) => {
  test.skip(!(await backendUp(page)), 'needs the backend')
  const b = await (await page.request.post('/api/boards', { data: { title: 'E2E menu' } })).json()
  await page.request.put(`/api/boards/${b.id}`, { data: { version: b.version, doc: { blocks: [{ id: 'n1', type: 'note', x: 0, y: 0, w: 360, h: 160, data: { text: 'Menu note', format: 'markdown' } }], edges: [] } } })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`/#/board/${b.id}`)
  const note = page.getByRole('group', { name: /^Note: Menu note/ })
  await note.locator('.block-drag').click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Duplicate' }).click()
  await expect(page.getByRole('group', { name: /^Note: Menu note/ })).toHaveCount(2)
  await note.first().locator('.block-drag').click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Ask about this block' }).click()
  await expect(page.getByRole('dialog', { name: 'Ask the tutor' })).toContainText('About the 1 selected block')
  await page.keyboard.press('Escape')

  await page.setViewportSize({ width: 375, height: 812 })
  // a phone is a narrow screen with a finger, not a narrow desktop window
  await page.addInitScript(() => { const real = window.matchMedia.bind(window); window.matchMedia = (q: string) => (q.includes('pointer: coarse') ? ({ matches: true, media: q, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false }) as MediaQueryList : real(q)) })
  await page.goto('/#/boards')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Boards need a bigger screen' })).toBeVisible()
  await page.goto(`/#/board/${b.id}`)
  await page.reload()
  await page.getByRole('link', { name: 'Open this board as a chat' }).click()
  await expect(page.getByLabel('Message')).toBeVisible()
  await page.request.delete(`/api/boards/${b.id}`)
})
