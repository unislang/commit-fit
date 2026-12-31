/** @file Test dashboard interaction in a real browser. */

import { test } from 'playwright/test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { ok as assertFixture } from 'node:assert/strict'

test.describe('main.ts', () => {
  /**
   * Find the calendar month named by the active filter.
   * @param chips - Visible filter text.
   * @returns Month in ISO form, when one is selected.
   */
  function month(chips: string) {
    return chips.match(/\d{4}-\d{2}/)?.[0]
  }

  /**
   * Read the commit count that the accessible table lists for a month.
   * @param rows - Cell text of each table row.
   * @param selected - Month in ISO form.
   * @returns Listed count, when the month has a row.
   */
  function monthTotal(rows: (string | null)[][], selected: string) {
    return rows.find(([date]) => date === selected)?.[1]
  }

  test.describe('dashboard', () => {
    // Open the local report offline.
    // Follow the file and line buckets to verify that both constraints apply to the same commits.
    test('should filter by file and line ranges offline', async ({ page }) => {
      const demo = resolve('examples/demo.html')
      await page.goto(pathToFileURL(demo).href)
      const age = await page.locator('#recency').innerText()
      assert.ok(age.includes('2 days ago'))
      assert.ok(await page.locator('#log').isHidden())
      /**
       * Read the first summary metric.
       * @returns Visible count text.
       */
      const count = () => page.locator('#metrics strong').first().textContent()
      assert.equal(await count(), '84')
      await page.locator('#advanced').click()
      await page.selectOption('#after', { label: 'v1.0' })
      assert.equal(await count(), '43')
      await page.locator('#reset').click()
      await page.selectOption('#author', 'sam@example.org')
      assert.equal(await count(), '21')
      assert.match(await page.locator('#authorHeading').innerText(), /Sam Lee/)
      await page.fill('#filters input', 'pending orders')
      await page.locator('#diff svg path[fill="#00725f"]').first().click()
      await page.locator('#changes').waitFor()
      await page.waitForFunction(() => {
        const img = document.querySelector('.diagram img')
        return img instanceof HTMLImageElement && img.naturalWidth > 0
      })
      await page.getByRole('button', { name: 'Mermaid source' }).press('Enter')
      assert.match(
        await page.locator('.diagram pre').innerText(),
        /Loop nesting/,
      )
      await page.locator('#reset').click()
      await page.locator('#projectsLink').click()
      await page.locator('#projects').waitFor()
      assert.match(await page.locator('#projects').innerText(), /Maven/)
      await page.locator('#reportsLink').click()
      await page.locator('.coupling img').waitFor()
      await page.selectOption('#persona', '#reports/6')
      const trialDetails = page.locator('.experiments .trial-records')
      await trialDetails.locator('summary').press('Enter')
      assert.equal(await trialDetails.getAttribute('open'), '')
      assert.match(
        await page.locator('.experiments').innerText(),
        /800 median saved/,
      )
      await page.locator('.evidence .rank button').first().click()
      await page.locator('#log details[open]').waitFor()
      assert.equal(await page.locator('#navCount').textContent(), '1')
      await page.locator('#homeLink').click()
      await page.locator('#overview').waitFor()
      assert.equal(await count(), '84')
      for (const [id, color, index, total] of [
        ['files', '#00725f', 1, '18'],
        ['lines', '#144ec9', 1, '3'],
      ] as const) {
        await page
          .locator('#' + id + ' svg path[fill="' + color + '"]')
          .nth(index)
          .click()
        assert.equal(await count(), total)
        await page.getByRole('button', { name: 'Reset', exact: true }).click()
      }
      await page.locator('#chart-toggle').click()
      const byMonth = await page
        .locator('#chart-data tbody tr')
        .evaluateAll((rows) =>
          rows.map((row) =>
            Array.from(row.querySelectorAll('td'), (cell) => cell.textContent),
          ),
        )
      assert.equal(byMonth.length, 14)
      await page.locator('#chart-toggle').click()
      await page.locator('#chart svg path[fill="#00725f"]').first().click()
      const selected = month(await page.locator('#chips').innerText())
      assert.ok(selected)
      assert.equal(await count(), monthTotal(byMonth, selected))
      await page.locator('#reset').click()
      await page.locator('#complexity svg path[fill="#b13325"]').first().click()
      assert.equal(await count(), '1')
      assert.equal(await page.locator('#recency').innerText(), age)
      await page.locator('#viewLog').press('Enter')
      await page.locator('#changes').waitFor()
      assert.ok(await page.locator('#overview').isHidden())
      assert.equal(await page.locator('#log details').count(), 1)
      await page.locator('#log summary').first().click()
      await page
        .locator('#log')
        .getByText(/Cyclomatic complexity/)
        .waitFor()
      await page.getByRole('button', { name: 'Reset', exact: true }).click()
      await page.locator('#log summary').first().click()
      await page.locator('#log .range').first().waitFor()
      await page.selectOption('#tag', 'Node manifest')
      assert.equal(await page.locator('#log details').count(), 1)
      assert.ok(await page.locator('#log .tag').first().isVisible())
      await page.goBack()
      await page.locator('#overview').waitFor()
      assert.equal(await count(), '1')
      await page.locator('#reset').click()
      await page.locator('#files-toggle').press('Enter')
      await page.locator('#files-data tbody button').nth(1).press('Enter')
      assert.equal(await count(), '18')
      await page.locator('#reset').click()
      await page.locator('#files-toggle').press('Enter')
      const long =
        'apps/' +
        'layer/'.repeat(50) +
        'test-needle/' +
        'unbroken'.repeat(24) +
        '/package.json'
      const source = readFileSync(demo, 'utf8').replaceAll(
        'apps/storefront/workspaces/identity/session-management/client/package.json',
        long,
      )
      await page.setContent(source)
      await page.selectOption('#dimension', 'File')
      await page.fill('#findArea', 'test-needle')
      assert.equal(await page.locator('#areas button').count(), 1)
      assert.equal(
        await page.locator('#areas .short b').textContent(),
        'package.json',
      )
      assert.ok(
        (await page.locator('#areas .short small').innerText()).includes('…'),
      )
      await page.locator('#expandPaths').press('Space')
      assert.equal(await page.locator('#areas .full').textContent(), long)
      await page.setViewportSize({ width: 320, height: 800 })
      // ECharts resizes its SVGs asynchronously in the ResizeObserver callback.
      await page.waitForFunction(() =>
        [...document.querySelectorAll('.plot')].every((plot) => {
          const svg = plot.querySelector('svg')
          return svg && svg.getBoundingClientRect().width <= plot.clientWidth
        }),
      )
      assert.ok(
        await page.evaluate(() => document.body.scrollWidth <= innerWidth),
      )
      await page.locator('#areas button').press('Enter')
      assert.equal(await count(), '1')
      assert.ok(
        (await page.locator('#chips button').innerText()).includes(long),
      )
      assert.ok(
        await page.evaluate(() => document.activeElement?.id === 'viewLog'),
      )
      await page.locator('#viewLog').press('Enter')
      await page.locator('#changes').waitFor()
      await page.locator('#log summary').first().press('Enter')
      await page.locator('#log .range').first().waitFor()
      assert.ok(
        await page.evaluate(() => document.body.scrollWidth <= innerWidth),
      )
      await page.locator('.diagram img').waitFor()
      assert.ok(
        await page.evaluate(() => document.body.scrollWidth <= innerWidth),
      )
      await page.locator('#reportsLink').click()
      await page.locator('#reports').waitFor()
      for (const value of await page
        .locator('#persona option')
        .evaluateAll((options) =>
          options.slice(1).map((o) => o.getAttribute('value')),
        )) {
        assertFixture(value, 'Missing persona')
        await page.selectOption('#persona', value)
        await page.locator('#reportsLink[href="' + value + '"]').waitFor()
        assert.ok(
          await page.evaluate(() => document.body.scrollWidth <= innerWidth),
        )
      }
      await page.locator('#changesLink').click()
      await page.locator('#reset').click()
      await page.locator('#log summary').nth(4).click()
      await page.locator('.footprint').waitFor()
      assert.match(
        await page.locator('.fileBrowser h3').innerText(),
        /2,504 files/,
      )
      assert.equal(await page.locator('.fileChange').count(), 20)
      await page.getByRole('button', { name: 'Next paths' }).click()
      await page
        .getByRole('searchbox', { name: 'Find a path in this commit' })
        .fill('item-2503.')
      assert.equal(await page.locator('.fileChange').count(), 1)
      await page.locator('.fileChange .link').click()
      await page.locator('.fileChange img').waitFor()
      assert.ok(
        await page.evaluate(() => document.body.scrollWidth <= innerWidth),
      )
      assert.deepEqual(await page.pageErrors(), [])
    })
  })
})
