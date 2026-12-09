// Screenshots for the README: node scripts/screens.mjs <chat id> [board id]
// Needs the app on :5173 and the backend on :8000. Writes ../assets/screens/*.png and a demo GIF frames folder.
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const [chat, board] = process.argv.slice(2)
const out = new URL('../../assets/screens/', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')
mkdirSync(out, { recursive: true })
const base = 'http://localhost:5173'
const browser = await chromium.launch({ channel: 'msedge' }) // the installed Edge, like the e2e tests

async function page(theme, viewport = { width: 1440, height: 900 }, extra = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, colorScheme: theme, ...extra })
  await ctx.addInitScript(([t]) => {
    localStorage.setItem('tutor-theme', t)
    localStorage.setItem('tutor-palette', 'ember')
    localStorage.setItem('tutor-visual-layout', 'right')
    localStorage.setItem('tutor-review-asked', new Date().toDateString())
  }, [theme])
  return ctx.newPage()
}
const shot = (p, name) => p.screenshot({ path: `${out}${name}.png` })
const settle = (p, ms = 1500) => p.waitForTimeout(ms)

for (const theme of ['dark', 'light']) {
  const p = await page(theme)
  await p.goto(`${base}/#/`)
  await settle(p)
  await shot(p, `home-${theme}`)

  await p.goto(`${base}/#/lab/dns`)
  await settle(p)
  for (let i = 0; i < 6; i++) { await p.getByRole('button', { name: /^Next/ }).first().click().catch(() => {}); await settle(p, 700) }
  await shot(p, `scene-${theme}`)

  if (chat) {
    await p.goto(`${base}/#/c/${chat}`)
    await settle(p, 3000)
    await shot(p, `chat-split-${theme}`)
  }
  await p.close()
}

if (chat) {
  const p = await page('dark')
  await p.goto(`${base}/#/c/${chat}`)
  await settle(p, 3000)
  await p.getByRole('radio', { name: 'Chat only' }).click()
  await settle(p)
  const quiz = p.getByRole('region', { name: 'Quiz' }).last()
  await quiz.scrollIntoViewIfNeeded()
  await quiz.getByRole('button').filter({ hasText: /^A/ }).first().click().catch(() => {})
  await settle(p, 600)
  await quiz.getByRole('button', { name: 'Explain this' }).click().catch(() => {})
  await settle(p, 600)
  await quiz.screenshot({ path: `${out}quiz-dark.png` })
  await p.getByRole('radio', { name: 'Visual right' }).click()
  await p.close()
}

{
  const p = await page('dark')
  await p.goto(`${base}/#/profile`)
  await settle(p)
  await p.getByRole('tab', { name: 'Appearance' }).click()
  await settle(p, 500)
  await shot(p, 'personalization-dark')
  await p.close()
}

if (board) {
  const p = await page('dark')
  await p.goto(`${base}/#/board/${board}`)
  await settle(p, 3000)
  await shot(p, 'board-dark')
  await p.close()
}

{
  const p = await page('dark', { width: 390, height: 844 }, { isMobile: true, hasTouch: true })
  if (chat) await p.goto(`${base}/#/c/${chat}`)
  else await p.goto(`${base}/#/`)
  await settle(p, 3000)
  await shot(p, 'phone-dark')
  await p.close()
}

await browser.close()
console.log('screens in', out)
