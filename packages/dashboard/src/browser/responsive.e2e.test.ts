/** @file Check responsive reflow across dashboard routes, filters and contributor evidence. */

import { test, expect, type Page } from 'playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

test.describe('main.ts', () => {
  const demo = pathToFileURL(resolve('examples/demo.html')).href

  const viewports = [
    { width: 320, height: 740 },
    { width: 390, height: 844 },
    { width: 568, height: 320 },
    { width: 768, height: 1024 },
    { width: 1024, height: 768 },
    { width: 1366, height: 900 },
  ]

  /**
   * Check document and panel boundaries independently of scrollable plot and table regions.
   * @param page - Local report after a viewport or route change.
   * @returns Promise resolving after the page fits its viewport.
   */
  async function fits(page: Page) {
    await expect
      .poll(() =>
        page.evaluate(() => {
          const out = Array.from(
            document.querySelectorAll<HTMLElement>(
              'header .top, main, main article, #filters, #people details, #contributions details, .contribution-example',
            ),
          )
            .filter((node) => {
              const bounds = node.getBoundingClientRect()
              return (
                bounds.width > 0 &&
                (bounds.left < -1 || bounds.right > innerWidth + 1)
              )
            })
            .map((node) => node.id || node.className || node.tagName)
          if (document.documentElement.scrollWidth > innerWidth)
            out.push('page')
          return out
        }),
      )
      .toEqual([])
  }

  /**
   * Exercise the expanded log and loaded role brief before measuring overflow.
   * @param page - Current browser fixture.
   * @param route - Active dashboard tab.
   * @returns Completion of route-specific preparation.
   */
  async function prepareRoute(page: Page, route: string) {
    if (route === 'changes')
      await page.locator('#log summary').first().press('Enter')
    if (route === 'reports')
      await expect(page.locator('#reports .brief').first()).toBeVisible()
  }

  /**
   * Resize through every tested viewport and check that the current view fits each one.
   * @param page - Local report showing the view under test.
   * @returns Promise resolving after the view fits all viewports.
   */
  async function fitsEveryViewport(page: Page) {
    for (const viewport of viewports) {
      await page.setViewportSize(viewport)
      await fits(page)
    }
  }

  test.describe('pageNavigation', () => {
    // Visit each view in both orientations.
    // Horizontal overflow belongs inside a scrollable data region, never on the document.
    test('should reflow all views in portrait and landscape', async ({
      page,
    }) => {
      await page.goto(demo)
      await expect(page.locator('#overview')).toBeVisible()
      await fitsEveryViewport(page)
      for (const route of [
        'trends',
        'health',
        'projects',
        'changes',
        'reports',
      ]) {
        await page.locator('#' + route + 'Link').click()
        await expect(page.locator('#' + route)).toBeVisible()
        await prepareRoute(page, route)
        await fitsEveryViewport(page)
      }
      expect(await page.pageErrors()).toEqual([])
    })
  })

  test.describe('selection', () => {
    // Move across the narrow breakpoint with a filter active.
    // Confirm that the value and focus survive the layout change.
    test('should preserve active filters and keyboard focus through the compact breakpoint', async ({
      page,
    }) => {
      await page.goto(demo)
      const author = page.locator('#author')
      const more = page.locator('#advanced')
      await author.selectOption('sam@example.org')
      await author.focus()
      await page.setViewportSize({ width: 320, height: 740 })
      await expect(more).toHaveAttribute('aria-expanded', 'true')
      await expect(author).toBeFocused()
      await expect(page.locator('#scope #author')).toHaveCount(1)
      await more.click()
      await expect(author).toBeHidden()
      await expect(page.locator('#chips')).toContainText('Author')
      await expect(page.locator('#metrics strong').first()).toHaveText('21')
      await fits(page)
      await page.setViewportSize({ width: 1024, height: 768 })
      await expect(author).toBeVisible()
      await expect(author).toHaveValue('sam@example.org')
      await page.setViewportSize({ width: 390, height: 844 })
      await expect(author).toBeHidden()
      await page.locator('#chips button').first().click()
      await expect(more).toBeFocused()
      await expect(page.locator('#metrics strong').first()).toHaveText('84')
      await more.press('Enter')
      await expect(author).toHaveValue('')
      await expect(page.locator('#type')).toBeVisible()
      await more.click()
      await page.locator('#reportsLink').click()
      await page.locator('.report-scope').click()
      await expect(author).toBeVisible()
      await expect(page.locator('#type')).toBeHidden()
      await fits(page)
      await page.locator('#homeLink').click()
      await expect(author).toBeHidden()
    })
  })

  test.describe('contributionPanel', () => {
    // Read the compact row, then expand it.
    // Match the headline rate to the detailed numerator and denominator.
    test('should keep the active rate in compact rows and the full breakdown in open details', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 740 })
      await page.goto(demo)
      const panel = page.locator('#contributions')
      await panel.getByLabel('Compare by').selectOption('followups')
      const item = panel.locator('details').first()
      const summary = item.locator('summary')
      await expect(summary.locator('.contribution-rate:visible')).toHaveCount(1)
      await expect(summary.locator('.chosen b')).toHaveText('6 / 18')
      const height = await summary.evaluate(
        (node) => node.getBoundingClientRect().height,
      )
      expect(height).toBeLessThan(150)
      await summary.press('Enter')
      await item.getByLabel('Show').selectOption({ index: 1 })
      await expect(
        item.locator('.contribution-more .contribution-rate:visible'),
      ).toHaveCount(6)
      await expect(item.locator('.contribution-example')).toHaveCount(6)
      await expect(item.locator('.contribution-totals dd')).toHaveText([
        '20',
        '3',
        '3',
      ])
      // Stress layout independently of the demo's short names and paths.
      await summary.locator('.contribution-id b').evaluate((n) => {
        n.textContent = 'long-name-'.repeat(14)
      })
      await item
        .locator('.contribution-example span')
        .first()
        .evaluate((n) => {
          n.textContent = 'packages/' + 'deep'.repeat(70) + '/module.ts'
        })
      for (const viewport of viewports) {
        await page.setViewportSize(viewport)
        await fits(page)
        await expect(item.locator('.contribution-rate:visible')).toHaveCount(7)
        await expect(item.locator('.contribution-example')).toHaveCount(6)
      }
      await expect(summary.locator('.contribution-rate:visible')).toHaveCount(7)
      await expect(item.locator('.contribution-more')).toBeHidden()
    })
  })

  test.describe('fileMap', () => {
    // Zoom with the keyboard and measure overflow.
    // The diagram should own any scrolling caused by magnification.
    test('should fit change maps by default and confine keyboard zoom and scrolling to the diagram', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 740 })
      await page.goto(demo + '#changes')
      await page.locator('#log summary').first().press('Enter')
      const chart = page.locator('#log .diagram').first()
      const pane = chart.locator('.diagram-viewport')
      await expect
        .poll(() =>
          pane
            .locator('img')
            .evaluate((image: HTMLImageElement) => image.naturalWidth),
        )
        .toBeGreaterThan(0)
      /**
       * Measure the horizontal scroll range inside the change map.
       * @returns The number of pixels available for horizontal scrolling.
       */
      const overflow = () =>
        pane.evaluate((node) => node.scrollWidth - node.clientWidth)
      expect(await overflow()).toBe(0)
      await chart.getByRole('button', { name: 'Enlarge' }).press('Enter')
      expect(await overflow()).toBeGreaterThan(0)
      await fits(page)
      await pane.press('ArrowRight')
      await expect
        .poll(() => pane.evaluate((node) => node.scrollLeft))
        .toBeGreaterThan(0)
      await chart.getByRole('button', { name: 'Fit width' }).press('Enter')
      expect(await overflow()).toBe(0)
      for (const viewport of viewports) {
        await page.setViewportSize(viewport)
        expect(await overflow()).toBe(0)
      }
    })
  })
})
