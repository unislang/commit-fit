/** @file Exercise the outcome comparisons with linked synthetic trials and keyboard navigation. */

import { expect, test } from 'playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

test.describe('outcome-view.ts', () => {
  test.describe('outcomeView', () => {
    // Compare totals with the entire trial set, including failed attempts.
    // Follow the task link to check that its scope is preserved.
    test('should attribute costs to all attempts and link directly to the selected task', async ({
      page,
    }) => {
      await page.goto(
        pathToFileURL(resolve('examples/demo.html')).href + '#reports/6',
      )
      const panel = page.locator('.outcomes')
      await expect(panel).toContainText('4/5 baseline passes')
      const tokens = panel
        .locator('.outcome-item summary')
        .filter({ hasText: 'Tokens per pass' })
      await expect(tokens).toContainText('4,000 tokens')
      await expect(tokens).toContainText('2,400 tokens')
      await expect(tokens).toContainText('Above norm')
      const concern = panel.locator('.outcome-item summary').first()
      await expect(concern).toContainText('Below norm')
      await expect(concern).toContainText('Tool calls per pass')
      await expect(concern).toBeInViewport()
      await expect(panel.locator('h3')).toHaveText(
        'Tool calls per pass rose from 11.25 to 13',
      )
      await expect(page.locator('#history')).toBeHidden()
      await concern.press('Enter')
      await expect(panel.locator('.outcome-item[open]')).toContainText(
        'repeated searches',
      )
      await expect(panel.locator('.outcome-item[open] small')).toBeVisible()
      await concern.press('Enter')
      await page.setViewportSize({ width: 360, height: 820 })
      await expect
        .poll(() =>
          page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        )
        .toBe(true)
      await expect(concern).toBeInViewport({ ratio: 1 })
      const filters = page.locator('.report-scope')
      await filters.press('Enter')
      await page.selectOption('#author', 'sam@example.org')
      await filters.press('Enter')
      await expect(filters).toHaveText('Filters · 21 of 84 commits')
      await expect(page.locator('#history')).toBeHidden()
      await filters.click()
      await page.locator('#reset').click()
      await filters.click()
      await expect(concern).toBeInViewport()
      await panel.getByText('Repository history', { exact: true }).click()
      await expect(panel).toContainText('earlier selected changes')
      await panel.getByRole('button', { name: 'Agent trials' }).click()
      const signals = page.locator('.screenings')
      await signals.locator('summary').press('Enter')
      const tradeoff = signals
        .locator('section')
        .filter({ hasText: 'Efficiency displacement' })
        .first()
      await expect(tradeoff).toContainText('Tool calls per pass rose')
      await expect(tradeoff).toContainText('compare all costs per pass')
      await panel.getByText('Inspect task changes').click()
      await expect(page.locator('#log > details[open]')).toHaveCount(1)
      expect(await page.pageErrors()).toEqual([])
    })
  })
})
