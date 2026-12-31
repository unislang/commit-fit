/** @file Follow the overview story from headline signals to a file and its commits. */

import { test, expect } from 'playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

test.describe('story.ts', () => {
  const demo = pathToFileURL(resolve('examples/demo.html')).href

  test.describe('story', () => {
    // Start from the vital signs, jump to the steepest period, then descend to one file.
    // The same period must appear on the chart and the map, and the file must open its own commits.
    test('should lead from the headline to a folder, a ranked file and its commits', async ({
      page,
    }) => {
      await page.goto(demo)
      await expect(page.locator('#vitals .vital')).toHaveCount(5)
      await expect(page.locator('.vital-window')).toContainText(
        'Last 30 days (2025-11-18 – 2025-12-17) compared with the 30 days before',
      )
      await expect(page.locator('#vitals .vital-delta').first()).toContainText(
        'than the prior 30 days',
      )
      await expect(page.locator('#growth-headline')).toContainText(
        /Complexity (grew|fell|changed) by/,
      )
      const map = page.locator('#codebase')
      await expect(map.locator('.cb-when')).toContainText('14 of 14')
      await page.locator('#growth-peak').click()
      await expect(map.locator('.cb-when')).toContainText('2025-10')
      await expect(map.locator('.cb-time')).toBeInViewport()
      await map.getByLabel('Tile color').selectOption('change')
      await expect(map.locator('.cb-key')).toContainText('↑ Complexity grew')
      await map.locator('.cb-browse summary').click()
      await map.locator('.cb-browse button', { hasText: 'src/' }).click()
      await expect(map.locator('.cb-crumbs [aria-current]')).toHaveText('src')
      await expect(map.locator('.cb-detail')).toContainText('Folder · 2025-10')
      await map.getByRole('button', { name: /Ranked files/ }).click()
      const first = map.locator('.cb-rank li button').first()
      await first.click()
      await expect(first).toHaveAttribute('aria-pressed', 'true')
      await expect(map.locator('.cb-detail')).toContainText('File · 2025-10')
      await map.getByRole('button', { name: /Show its folder/ }).click()
      await expect(
        map.getByRole('button', { name: /Map · top down/ }),
      ).toHaveAttribute('aria-pressed', 'true')
      await map.locator('.cb-all').click()
      await expect(page.locator('#changes')).toBeVisible()
      await expect(page.locator('#results')).toContainText(/of 84 commits/)
      await expect(page.locator('#log > details').first()).toBeVisible()
    })
  })

  test.describe('codebaseMap', () => {
    test.use({ reducedMotion: 'reduce' })

    // Move through time and read the chart's data using only the keyboard.
    // Each step must update the stated period, and playback must start and stop on request.
    test('should travel through time and expose the chart as a table from the keyboard', async ({
      page,
    }) => {
      await page.goto(demo)
      const map = page.locator('#codebase')
      const when = map.locator('.cb-when')
      await map.getByLabel('Period', { exact: true }).focus()
      await page.keyboard.press('ArrowLeft')
      await expect(when).toContainText('13 of 14')
      await map.getByRole('button', { name: 'Previous period' }).press('Enter')
      await expect(when).toContainText('12 of 14')
      const play = map.locator('.cb-play')
      await play.press('Enter')
      await expect(play).toHaveText('Pause')
      await expect(when).toContainText('13 of 14')
      await play.press('Enter')
      await expect(play).toHaveText('Play')
      await page.locator('#growth-toggle').press('Enter')
      const rows = page.locator('#growth-data tbody tr')
      await expect(rows).toHaveCount(14)
      await rows.first().getByRole('button').press('Enter')
      await expect(when).toContainText('1 of 14')
    })
  })

  test.describe('drawLens', () => {
    // Switch the followed concern with the keyboard while a past period is on screen.
    // The headline, chart title, map legend, ranking and detail panel must all change to that concern and the period must stay.
    test('should follow another concern through the chart and the map', async ({
      page,
    }) => {
      await page.goto(demo)
      const lens = page.locator('#lens')
      const map = page.locator('#codebase')
      await expect(lens.getByRole('button')).toHaveCount(5)
      await expect(
        lens.getByRole('button', { name: 'Complexity' }),
      ).toHaveAttribute('aria-pressed', 'true')
      await map.getByRole('button', { name: 'Previous period' }).click()
      await expect(map.locator('.cb-when')).toContainText('13 of 14')
      await lens.getByRole('button', { name: 'Review findings' }).press('Enter')
      await expect(
        lens.getByRole('button', { name: 'Review findings' }),
      ).toHaveAttribute('aria-pressed', 'true')
      await expect(page.locator('#growth-title')).toHaveText(
        'Review findings over time',
      )
      await expect(page.locator('#growth-headline')).toContainText(
        /review findings from 2024-11 to 2025-12/,
      )
      await expect(page.locator('#growth-method')).toContainText(
        'findings tied to a file',
      )
      await expect(map.locator('.cb-when')).toContainText('13 of 14')
      await expect(map.locator('.cb-key')).toContainText('Color: findings')
      await expect(map.locator('.cb-followed')).toContainText('Findings')
      await expect(map.getByLabel('Tile color')).toContainText(
        'Findings so far',
      )
      await map.getByRole('button', { name: /Ranked files/ }).click()
      await expect(map.locator('.cb-rank [role=status]')).toContainText(
        'files by findings',
      )
      await lens.getByRole('button', { name: 'Change volume' }).press('Space')
      await expect(page.locator('#growth-headline')).toContainText(
        'lines changed from',
      )
      await expect(map.locator('.cb-rank [role=status]')).toContainText(
        'files by lines changed',
      )
    })
  })

  test.describe('layout', () => {
    test.use({ viewport: { width: 390, height: 844 } })

    // Open the story on a phone.
    // Every panel must fit the viewport width with the detail panel stacked under the map.
    test('should stack the story without horizontal scrolling on a phone', async ({
      page,
    }) => {
      await page.goto(demo)
      await expect(page.locator('#vitals .vital')).toHaveCount(5)
      const map = page.locator('#codebase')
      await map.scrollIntoViewIfNeeded()
      await expect(map.locator('.cb-detail')).toBeVisible()
      const plot = await map.locator('.cb-plot').boundingBox()
      const detail = await map.locator('.cb-detail').boundingBox()
      expect(plot).not.toBeNull()
      expect(detail).not.toBeNull()
      expect(Number(detail?.y)).toBeGreaterThan(Number(plot?.y))
      expect(
        await page.evaluate(
          () => document.body.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true)
    })
  })
})
