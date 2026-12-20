/** @file Keep key evidence on screen and secondary controls reachable on phones. */
import { test, expect } from 'playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const demo = pathToFileURL(resolve('examples/demo.html')).href
test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })

test('leads with counts, retains map settings and puts security warnings first', async ({
  page,
}) => {
  await page.goto(demo)
  const cards = page.locator('#metrics article')
  await expect(cards).toHaveCount(4)
  for (const card of await cards.all())
    await expect(card).toBeInViewport({ ratio: 1 })
  const settings = page.getByRole('button', { name: /Map settings/ })
  await expect(settings).toHaveAttribute('aria-expanded', 'false')
  await settings.press('Enter')
  const color = page.getByLabel('Color by')
  await color.selectOption('Volume')
  await settings.press('Space')
  await expect(color).toBeHidden()
  await settings.press('Enter')
  await expect(color).toHaveValue('Volume')
  await page.selectOption('#persona', '#reports/4')
  const warnings = page.getByRole('heading', { name: 'Control warnings' })
  await expect(warnings).toBeInViewport({ ratio: 1 })
  await expect(page.locator('#exploreRole')).not.toBeInViewport()
  await expect(cards.first()).toBeHidden()
  await page.locator('#healthLink').click()
  const guide = page
    .locator('.reading-guide:visible')
    .filter({ hasText: 'How to read priorities' })
  await guide.locator('summary').press('Enter')
  await expect(guide.locator('.review-guide')).toBeVisible()
})

test('shows a dated comparison and a chart before scrolling with filters available', async ({
  page,
}) => {
  await page.goto(demo + '#trends')
  const scope = page.locator('.report-scope')
  await expect(scope).toHaveAttribute('aria-expanded', 'false')
  await expect(page.locator('#history')).toBeHidden()
  const snapshot = page.locator('.time-snapshot')
  await expect(snapshot).toContainText('2025-12')
  await expect(snapshot).toContainText('vs prior month')
  await expect(page.locator('.quality-plot')).toBeInViewport({ ratio: 0.25 })
  await page.getByRole('button', { name: 'Previous period' }).press('Enter')
  await expect(snapshot).toContainText('2025-11')
  await scope.press('Enter')
  await expect(page.locator('#author')).toBeVisible()
  await scope.press('Space')
  await expect(snapshot).toContainText('2025-11')
})

test('keeps the pager readable and the open revision when a phone rotates', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 844 })
  await page.goto(demo + '#changes')
  const commits = page.locator('#log > details')
  await expect(commits).toHaveCount(10)
  const first = commits.first().locator('summary').first()
  await expect(first).toBeInViewport()
  const older = page.getByRole('button', { name: 'Older', exact: true })
  await expect(older).toBeInViewport({ ratio: 1 })
  expect(await older.evaluate((b) => b.clientHeight)).toBeLessThan(64)
  await first.press('Enter')
  await page.setViewportSize({ width: 880, height: 420 })
  await expect(commits.first()).toHaveAttribute('open', '')
  await older.click()
  await expect(commits).toHaveCount(20)
  await expect(commits.first()).toHaveAttribute('open', '')
  await older.click()
  await expect(commits).toHaveCount(20)
  await expect(page.locator('.window-controls small')).toHaveText(
    '11–30 of 84 commits',
  )
})
