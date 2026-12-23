/** @file Trace grade evidence through the offline demo on small screens. */

import { test, expect } from 'playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

test.describe('grade.ts', () => {
  test.describe('showGrade', () => {
    // Clear the selection by following a grade concern.
    // Confirm that the repository grade and the destination use the same evidence.
    test('should keep grades repository-wide and open the measured concerns even from an empty filter', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 360, height: 844 })
      await page.goto(pathToFileURL(resolve('examples/demo.html')).href)
      const grade = page.getByRole('region', { name: 'Repository grade' })
      await expect(grade.locator('summary')).toContainText('Improved from D')
      await expect(grade.locator('.grade-letter')).toHaveText('C')
      await page
        .locator('#filters input[type=search]')
        .fill('no-matching-commit')
      await expect(page.locator('#selection-empty')).toBeVisible()
      await grade.locator('summary').press('Enter')
      await expect(grade.locator('.grade-area')).toHaveCount(5)
      await expect(grade).toContainText('3 / 11 defect signals')
      await expect(grade).toContainText('2 / 14 CI declines')
      await expect(
        grade.getByRole('button', { name: 'Change safety unmeasured (3)' }),
      ).toBeVisible()
      expect(
        await page.evaluate(
          () => document.body.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true)
      await grade
        .getByRole('button', { name: 'Verification concerns (2)' })
        .press('Enter')
      await expect(grade).toBeHidden()
      await expect(page.locator('#log > details')).toHaveCount(2)
      await expect(page.locator('#results')).toHaveText('2 of 84 commits')
      await page.locator('#healthLink').click()
      await expect(grade).toBeVisible()
      await grade
        .getByRole('button', { name: 'Change safety measured (11)' })
        .click()
      await expect(page.locator('#results')).toHaveText('11 of 84 commits')
      await expect(page.locator('#log > details')).toHaveCount(10)
    })
  })
})
