import { expect, test, type Page } from '@playwright/test'

const clock = (page: Page) => page.locator('.clock')

async function stepTimes(page: Page, n: number) {
  for (let i = 0; i < n; i++) await page.getByRole('button', { name: 'Step', exact: true }).click()
}

test('load, pick a scenario, run, reset and replay gives the same numbers', async ({ page }) => {
  test.setTimeout(150_000) // 240 single steps; slow when the whole suite runs at once
  await page.goto('/#/lab')
  await expect(page.getByRole('button', { name: 'Start' })).toBeVisible()

  await page.getByLabel('Scenario').selectOption({ label: 'Overload' })
  await stepTimes(page, 120)
  const first = await page.getByLabel(/^Turned away:/).getAttribute('aria-label')
  expect(first).not.toBe('Turned away: 0')

  await page.getByRole('button', { name: 'Reset' }).click()
  await expect(clock(page)).toContainText('0.0 s')
  await expect(page.getByLabel(/^Turned away:/)).toHaveAttribute('aria-label', 'Turned away: 0')

  await stepTimes(page, 120) // same seed and inputs: identical result
  await expect(page.getByLabel(/^Turned away:/)).toHaveAttribute('aria-label', first!)
})

test('running moves the clock; the replay slider goes back in time without adding events', async ({ page }) => {
  await page.goto('/#/lab')
  await page.getByRole('button', { name: 'Start' }).click()
  await expect(clock(page)).toContainText(/Running · [1-9]/, { timeout: 8000 })
  await page.getByRole('button', { name: 'Pause' }).click()
  const paused = await clock(page).innerText()

  await page.getByLabel(/^Replay/).focus()
  await page.keyboard.press('Home')
  await expect(clock(page)).toContainText('0.0 s')
  await page.keyboard.press('End')
  await expect(clock(page)).toHaveText(paused)
})

test('a lesson plays from the first to the last step with the keyboard', async ({ page }) => {
  await page.goto('/#/lab/dns')
  await expect(page.getByText(/Step 1 of 6/)).toBeVisible()
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight')
  await expect(page.getByText(/Step 6 of 6/)).toBeVisible()
  await expect(page.getByRole('button', { name: /Next/ })).toBeDisabled()
})
