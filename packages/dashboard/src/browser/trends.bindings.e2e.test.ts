/** @file Test period and review coverage bindings in Playwright. */

import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { test, expect, type Page } from 'playwright/test'
import { reportSchema, type Commit, type ReviewDepth } from '@commit-fit/domain'
import { dashboard } from '../index.js'

test.describe('main.ts', () => {
  /**
   * Build consistent file counts for a measured change or an unmeasured documentation edit.
   * @param delta - Complexity change or null for documentation.
   * @returns File and revision measurements.
   */
  function measurements(delta: number | null) {
    if (delta === null) return fileCounts('docs', 'readme.md', 2, 0)
    return {
      ...fileCounts(
        'src',
        'router.ts',
        Math.max(1, delta),
        Math.max(0, -delta),
      ),
      complexity: { before: 10, after: 10 + delta, delta, measured: 1 },
    }
  }
  /**
   * Describe one changed file with matching revision totals.
   * @param folder - Folder containing the file.
   * @param name - File name inside the folder.
   * @param added - Lines added.
   * @param deleted - Lines deleted.
   * @returns File and revision line counts.
   */
  function fileCounts(
    folder: string,
    name: string,
    added: number,
    deleted: number,
  ) {
    return {
      added,
      deleted,
      files: [
        {
          path: folder + '/' + name,
          folder,
          added,
          deleted,
          ranges: [],
          area: 'service',
          binary: false,
        },
      ],
    }
  }

  // Fixed examples make the expected balances independent of the reporting implementation.
  /**
   * Create a revision with controlled quality evidence.
   * @param id - Commit ID.
   * @param date - Commit date.
   * @param author - Author ID.
   * @param delta - Complexity change.
   * @param review - Review coverage and observed defect count.
   * @returns Synthetic quality input.
   */
  function change(
    id: string,
    date: string,
    author: string,
    delta: number | null,
    review: { reviewed: ReviewDepth; signals?: number },
  ): Commit {
    const { reviewed, signals = 0 } = review
    return {
      id,
      date,
      name: author,
      author,
      email: author,
      subject: id,
      title: id,
      summary: id,
      parents: [],
      type: 'feat',
      scope: 'service',
      feature: 'routing',
      reviewed,
      links: [],
      ...measurements(delta),
      findings: Array.from({ length: signals }, () => ({
        rule: 'DIFF defect signal',
        detail: 'Verify route fallback',
        severity: 'medium' as const,
      })),
    }
  }

  test.beforeEach(async ({ page }, info) => {
    const file = info.outputPath('index.html')
    const commits: Commit[] = [
      {
        ...change('baseline', '2024-11-30', 'A', 4, { reviewed: 'full' }),
        committedAt: '2024-11-30T23:30:00-02:00',
      },
      change('grow', '2025-01-01', 'A', 9, { reviewed: 'full', signals: 2 }),
      change('simplify', '2025-01-02', 'B', -8, { reviewed: 'full' }),
      change('guide', '2025-01-03', 'B', null, { reviewed: 'rules' }),
      change('partial', '2025-02-02', 'A', 3, {
        reviewed: 'partial',
        signals: 1,
      }),
      {
        ...change('merge', '2025-02-03', 'B', 60, { reviewed: 'rules' }),
        parents: ['grow', 'partial'],
        type: 'merge',
      },
      change('notes', '2025-04-01', 'A', null, { reviewed: 'rules' }),
    ]
    const report = reportSchema.parse({
      head: 'notes',
      repo: 'history',
      provider: 'sample',
      generated: '2025-04-03',
      commits,
      profiles: [],
    })
    writeFileSync(file, dashboard(report))
    await page.goto(pathToFileURL(file).href + '#trends')
    await expect(page.locator('.quality-plot canvas').first()).toBeVisible()
  })

  test.afterEach(async ({ page }) => {
    expect(await page.pageErrors()).toEqual([])
  })

  /**
   * Collect accessible controls and data in the time explorer.
   * @param page - Playwright page.
   * @returns Timeline locators and data reader.
   */
  function explorer(page: Page) {
    const root = page.locator('#trends')
    /**
     * Find a named timeline action.
     * @param name - Accessible name.
     * @returns Button locator.
     */
    const button = (name: string) =>
      root.getByRole('button', { name, exact: true })
    const period = root.getByRole('combobox', { name: 'Selected period' })
    const slider = root.getByRole('slider', { name: 'Move through history' })
    const table = root
      .getByRole('region', { name: 'Quality measurements' })
      .getByRole('table')
    /**
     * Read the data underlying visible chart periods.
     * @returns Displayed table cell values.
     */
    const values = () =>
      table
        .locator('tbody tr')
        .evaluateAll((rows) =>
          rows.map((row) =>
            Array.from(row.querySelectorAll('td'), (cell) => cell.textContent),
          ),
        )
    return { root, period, slider, button, table, values }
  }

  test.describe('qualityOptions', () => {
    // Use the offset timestamp near month end to catch local-time grouping.
    // Zoom and compare the visible balances with the fixed ledger.
    test('should preserve UTC complexity balances through zoom', async ({
      page,
    }) => {
      const { root, period, slider, button, table, values } = explorer(page)
      await button('Data table').click()
      await expect(table.getByRole('columnheader')).toHaveText([
        'Month',
        'Commits',
        'Measured',
        'Open',
        'Low',
        'High',
        'Close',
        'Net',
        'Mean',
      ])
      expect(await values()).toEqual([
        ['2024-12', '1', '1', '0', '0', '4', '4', '4', '—'],
        ['2025-01', '3', '2', '4', '4', '13', '5', '1', '—'],
        ['2025-02', '1', '1', '5', '5', '8', '8', '3', '5.67'],
        ['2025-04', '1', '0', '—', '—', '—', '—', '—', '—'],
      ])
      await button('Largest offset · 2025-01 (8)').click()
      await expect(period).toHaveValue('2025-01')
      await expect(root.locator('.time-tip')).toHaveText(
        'Net change 1 · Total movement 17 (+9 / −8)',
      )
      await expect(table.locator('[aria-pressed=true]')).toHaveText('2025-01')
      await expect(root.locator('.time-readout dd')).toHaveText([
        '+1',
        '—',
        '2 / 3',
        '4',
        '4 – 13',
        '+9 / −8',
      ])
      await expect(root.locator('.period-metrics strong')).toHaveText([
        '2',
        '12',
        '8',
        '2',
      ])
      await slider.press('ArrowRight')
      await expect(root.locator('.time-readout strong')).toHaveText('8')
      await expect(slider).toHaveAttribute(
        'aria-valuetext',
        '2025-02 · 1 commit',
      )
      await root
        .getByRole('combobox', { name: 'Time scale' })
        .selectOption({ label: 'Year' })
      await expect(period).toHaveValue('2025')
      await expect(root.locator('.time-readout strong')).toHaveText('8')
      await button('Explore months').click()
      await expect(period.locator('option')).toHaveText([
        '2025-01',
        '2025-02',
        '2025-04',
      ])
      await button('2025-01').click()
      await button('Explore days').click()
      expect(await values()).toEqual([
        ['2025-01-01', '1', '1', '4', '4', '13', '13', '9', '—'],
        ['2025-01-02', '1', '1', '13', '5', '13', '5', '-8', '—'],
        ['2025-01-03', '1', '0', '—', '—', '—', '—', '—', '—'],
      ])
      await expect(button('Open matching commits (0)')).toBeDisabled()
      await page.locator('.report-scope').click()
      await page.locator('#filters input').fill('no results here')
      await expect(slider).toBeHidden()
      await expect(root.locator('.time-context')).toBeHidden()
      const notice = page.locator('#selection-empty')
      await expect(notice.getByRole('heading')).toHaveText(
        'No commits match this selection',
      )
      await expect(root.locator('.time-explorer')).toBeHidden()
      await notice.getByRole('button', { name: 'Clear filters' }).click()
      await expect(notice).toBeHidden()
      await expect(slider).toBeVisible()
    })
    // Count reviewed revisions once even when one revision carries multiple findings.
    // Include partial coverage in the comparison.
    test('should weight defect rates by unique reviews', async ({ page }) => {
      const { root, button, values, period } = explorer(page)
      await root
        .getByRole('combobox', { name: 'Measure', exact: true })
        .selectOption({ label: 'DIFF defect signals' })
      await button('Data table').click()
      expect(await values()).toEqual([
        ['2024-12', '1', '1', '0', '0', '—'],
        ['2025-01', '3', '2', '1', '50', '—'],
        ['2025-02', '1', '1', '1', '100', '50'],
        ['2025-04', '1', '0', '—', '—', '—'],
      ])
      await button('2025-02').click()
      await expect(root.locator('.time-readout dd')).toHaveText([
        '+50 pp',
        '50%',
        '1 / 1',
      ])
      await page.locator('.report-scope').click()
      await page.selectOption('#author', 'A')
      await period.selectOption('2025-01')
      await expect(root.locator('.time-readout strong')).toHaveText('100%')
      await expect(root.locator('.period-evidence button small')).toHaveText(
        'Verify route fallback',
      )
      await button('Open matching commits (1)').click()
      await expect(page.locator('#log > details > summary b .mono')).toHaveText(
        ['grow'],
      )
      await expect(page.locator('#log > details[open] p.warn')).toHaveCount(2)
      await page.goBack()
      await expect(period).toHaveValue('2025-01')
      await expect(page.locator('#author')).toHaveValue('A')
    })
  })

  test.describe('fileMap', () => {
    // Follow the repeated path from the aggregate to its revisions.
    // Unrelated changes must stay outside the drill-down.
    test('should group repeated paths and open the matching revisions', async ({
      page,
    }) => {
      const { root, period, button } = explorer(page)
      await period.selectOption('2025-01')
      await button('File map').click()
      await root.locator('.file-map summary').click()
      const list = root.locator('.file-list')
      await expect(list.locator('button span')).toHaveText(['src/', 'docs/'])
      await expect(list.locator('button b')).toHaveText(['+10 −8', '+2 −0'])
      await list.getByText('src/', { exact: true }).click()
      await expect(list.locator('button span')).toHaveText(['router.ts'])
      await period.selectOption('2025-04')
      await expect(root.locator('.file-plot')).toBeHidden()
      await expect(list.locator('button')).toHaveCount(0)
      await period.selectOption('2025-02')
      await expect(list.locator('button b')).toHaveText(['+3 −0'])
      await period.selectOption('2025-01')
      await list.locator('button').click()
      await expect(page.locator('#log > details > summary b .mono')).toHaveText(
        ['simplify', 'grow'],
      )
      await expect(page.locator('#chips')).toContainText('src/router.ts')
    })
  })

  test.describe('timeExplorer', () => {
    // Toggle reduced motion during navigation.
    // Missing months must remain gaps in both the canvas and the accessible values.
    test('should keep keyboard, canvas, values and missing months aligned when the motion preference changes', async ({
      page,
    }) => {
      const { root, slider, period, button } = explorer(page)
      const plot = root.locator('.quality-plot')
      const reading = root.locator('.time-readout strong')
      await page.emulateMedia({ reducedMotion: 'no-preference' })
      await period.selectOption('2024-12')
      await slider.press('ArrowRight')
      await expect(period).toHaveValue('2025-01')
      await expect(reading).toHaveText('5')
      await slider.press('ArrowRight')
      await expect(reading).toHaveText('8')
      await expect(plot.locator('canvas').first()).toBeVisible()
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await slider.press('ArrowRight')
      await expect(period).toHaveValue('2025-04')
      await expect(reading).toHaveText('—')
      await expect(root.locator('.time-tip')).toContainText(
        'No eligible changes',
      )
      await slider.press('ArrowLeft')
      await button('Data table').click()
      await expect(root.locator('tbody [aria-pressed=true]')).toHaveText(
        '2025-02',
      )
      await expect(reading).toHaveText('8')
    })
  })
})
