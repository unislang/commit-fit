/** @file Verify a five-digit offline history keeps bounded, correctly keyed browser views. */

import { expect, test, type Page } from 'playwright/test'
import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { dashboard } from '../index.js'
import type { Commit, Report, ChangedFile } from '@commit-fit/domain'
import { ok as assertFixture } from 'node:assert/strict'

test.describe('history.ts', () => {
  /**
   * Generate a range for each added line to exercise the file pager.
   * @param added - Number of isolated additions in the revision.
   * @returns One source file with the requested ranges.
   */
  function itemFile(added: number): ChangedFile {
    return {
      path: 'src/item.ts',
      role: 'source',
      folder: 'src',
      area: 'src',
      binary: false,
      added,
      deleted: 0,
      ranges: Array.from({ length: added }, (_, i) => ({
        oldStart: 0,
        newStart: i + 1,
        added: 1,
        deleted: 0,
      })),
    }
  }
  /**
   * Build an ordered history covering many calendar windows and a long range list.
   * @returns A reproducible synthetic repository with a partial final page.
   */
  function historyFixture(): Report {
    const commits: Commit[] = Array.from({ length: 10003 }, (_, index) => {
      const id = String(index).padStart(9, '0')
      const title = 'Change ' + id
      const added = index === 0 ? 201 : 1
      return {
        id,
        name: 'Sam',
        author: 'sam',
        email: 'sam@example.org',
        parents: index ? [String(index - 1).padStart(9, '0')] : [],
        date: new Date(Date.UTC(1996, 0, 1 + index)).toISOString(),
        subject: title,
        title,
        type: 'feat',
        scope: 'src',
        feature: 'Catalog',
        added,
        deleted: 0,
        summary: title,
        findings: [],
        links: [],
        reviewed: 'rules',
        files: [itemFile(added)],
      }
    })
    return {
      repo: 'synthetic',
      generated: '2026-01-01',
      provider: 'offline',
      profiles: [],
      commits,
      head: '000010002',
    }
  }

  /**
   * Open a chart's data table and compare its first two pages.
   * @param page - Browser page showing the overview.
   * @param chart - Chart identifier prefix.
   * @param limit - Expected row count of a full page.
   * @param revisions - Last listed revision of the first and second page, when rows name revisions.
   * @returns A promise resolving after both pages are verified.
   */
  async function verifyTable(
    page: Page,
    chart: string,
    limit: number,
    revisions: readonly string[],
  ) {
    await page.locator('#' + chart + '-toggle').click()
    const body = page.locator('#' + chart + '-data tbody tr')
    await expect(body).toHaveCount(limit)
    for (const id of revisions.slice(0, 1))
      await expect(body.last()).toContainText(id)
    await page
      .locator('#' + chart + '-pages button')
      .first()
      .click()
    await expect(body).toHaveCount(limit)
    for (const id of revisions.slice(1))
      await expect(body.last()).toContainText(id)
  }

  test.describe('changeLog', () => {
    // Open the Spanish preview and page through the log. Labels, counts and the
    // window status are translated, and numbers use Spanish digit grouping.
    // Older keeps the first page mounted, so the window grows to 1–100.
    test('should localize log navigation and summaries in Spanish', async ({
      page,
    }, info) => {
      const path = info.outputPath('history-es.html')
      writeFileSync(path, dashboard(historyFixture()))
      await page.goto(pathToFileURL(path).href + '?lang=es#changes')
      const nav = page.getByRole('group', { name: 'Navegación de commits' })
      await expect(nav).toContainText('1–50 de 10.003 commits')
      await expect(page.locator('#log > details').first()).toContainText(
        'archivo',
      )
      await nav.getByRole('button', { name: 'Commits anteriores' }).click()
      await expect(nav).toContainText('1–100 de 10.003 commits')
      await expect(
        page.locator('#log > details').nth(50).locator('summary'),
      ).toBeFocused()
      await expect(
        nav.getByRole('spinbutton', { name: 'Página de historial de commits' }),
      ).toHaveValue('2')
      await expect(
        nav.getByRole('button', { name: 'Más recientes' }),
      ).toBeDisabled()
    })

    // Jump to the partial last page of 10,003 commits and inspect the longest range list.
    // Check DOM bounds as well as page totals.
    test('should bound pages while navigating a large history', async ({
      page,
    }, info) => {
      const path = info.outputPath('history.html')
      writeFileSync(path, dashboard(historyFixture()))
      await page.goto(pathToFileURL(path).href + '#changes')
      const rows = page.locator('#log > details')
      await expect(rows).toHaveCount(50)
      await expect(
        page.locator(
          'script[data-history], #report, #metrics article, #health article',
        ),
      ).toHaveCount(0)
      const nav = page.getByRole('group', { name: 'Commit navigation' })
      await expect(nav).toContainText('1–50 of 10,003')
      for (let i = 1; i <= 5; i++) {
        await nav.getByRole('button', { name: 'Older commits' }).click()
        await expect(rows).toHaveCount(100)
        await expect(rows.first()).toContainText(
          String(10002 - (i - 1) * 50).padStart(9, '0'),
        )
        await expect(rows.nth(50).locator('summary')).toBeFocused()
      }
      await nav.getByText('Newer commits').click()
      await expect(nav).toContainText('151–250')
      const direct = nav.getByRole('spinbutton', {
        name: 'Page of commit history',
      })
      await direct.fill('101')
      await direct.press('Enter')
      await expect(rows.first()).toContainText('Change 000005002')
      await nav.getByText('Oldest').click()
      await expect(rows).toHaveCount(3)
      await rows.last().locator('summary').click()
      const jump = page.getByRole('spinbutton', { name: 'Page of ranges' })
      await jump.fill('11')
      await jump.press('Enter')
      await expect(page.locator('.fileChange .range')).toHaveText([
        'Old — → New 201',
      ])
      const search = page.getByRole('searchbox', { name: 'Search history' })
      await search.fill('nonexistent')
      await search.fill('000008061')
      await expect(rows).toHaveCount(1)
      await expect(rows.first()).toContainText('Change 000008061')
      await page.locator('#reset').click()
      await expect(rows).toHaveCount(50)
      await page.locator('#homeLink').click()
      await expect(rows).toHaveCount(0)
      await expect(page.locator('#metrics strong').first()).toHaveText('10,003')
      const contributor = page.locator('#contributions details').first()
      await contributor.locator('summary').press('Enter')
      await expect(
        contributor.locator('.contribution-totals dd').first(),
      ).toHaveText('10,002')
      await expect(contributor.locator('.contribution-example')).toHaveCount(0)
      await expect(contributor.locator('.evidence-periods button')).toHaveCount(
        12,
      )
      await contributor.getByLabel('Year').selectOption('2020')
      await contributor.locator('.evidence-periods button').first().click()
      await expect(contributor.locator('.contribution-example')).toHaveCount(6)
      await expect(contributor.locator('.evidence-list')).toContainText(
        '1–6 of 31',
      )
      await contributor
        .getByRole('button', { name: 'Next eligible changes' })
        .click()
      await expect(contributor.locator('.evidence-list')).toContainText(
        '7–12 of 31',
      )
      for (const [chart, limit, revisions] of [
        ['diff', 100, ['000010002', '000009902']],
        ['complexity', 100, ['000010002', '000009902']],
        ['chart', 120, []],
      ] as const)
        await verifyTable(page, chart, limit, revisions)
      const pageNumber = page.getByRole('spinbutton', { name: 'Page of diffs' })
      await pageNumber.fill('1')
      await pageNumber.press('Enter')
      await expect(page.locator('#diff-data tbody tr')).toHaveCount(3)
      await page.locator('#diff-data tbody button').first().click()
      await expect(rows).toHaveCount(1)
      await expect(rows.first()).toContainText('Change 000000000')
      await page.locator('#trendsLink').click()
      await page
        .getByRole('combobox', { name: 'Time scale' })
        .selectOption('Day')
      await page.getByRole('button', { name: 'Data table' }).click()
      const periods = page.locator('#trends .inventory-table tbody tr')
      await expect(periods).toHaveCount(120)
      const slider = page.getByRole('slider', { name: 'Move through history' })
      await slider.press('Home')
      await expect(periods).toHaveCount(43)
      await expect(periods.first()).toContainText('1996-01-01')
      await slider.press('End')
      await expect(periods).toHaveCount(120)
      expect(await page.pageErrors()).toEqual([])
    })
  })

  test.describe('roleClient', () => {
    // Change filters while the worker is processing the prior request.
    // Only the newest result should own the controls.
    test('should replace obsolete worker views and restore controls', async ({
      page,
    }, info) => {
      const path = info.outputPath('reports.html')
      writeFileSync(path, dashboard(historyFixture()))
      const started = page.waitForEvent('worker')
      await page.goto(pathToFileURL(path).href + '#reports/1')
      await started
      await page.selectOption('#persona', '#reports/2')
      await expect(page.locator('#report-work .rank')).toContainText('10,003')
      await expect(page.locator('#report-ownership')).toHaveCount(0)
      await page.selectOption('#persona', '#reports/1')
      await expect(page.locator('#report-ownership')).toContainText(
        'src/item.ts',
      )
      await page.locator('.report-scope').click()
      await page.locator('#filters input').fill('Change 000010002')
      await expect(page.locator('.report-scope')).toContainText('1 of 10,003')
      await expect(page.locator('#report-ownership')).toContainText(
        'No matching observations',
      )
      expect(await page.pageErrors()).toEqual([])
    })
    // Select one project in a shared revision.
    // File counts must exclude its neighbors and unknown evidence must stay visible.
    test('should isolate paths on shared commits and flag missing evidence', async ({
      page,
    }, info) => {
      const report = historyFixture()
      const head = report.commits.at(-1)
      const file = head?.files[0]
      assertFixture(!(!head || !file), 'Missing fixture')
      head.findings = [
        { severity: 'medium', rule: 'Whole change', detail: 'review' },
        {
          severity: 'medium',
          rule: 'Check',
          detail: 'backend',
          location: { basis: 'measurement', path: 'backend/api.py' },
        },
      ]
      head.added = 301
      head.files = [
        {
          ...file,
          path: 'frontend/main.ts',
          project: 'frontend',
          language: 'TypeScript',
        },
        {
          ...file,
          path: 'backend/api.py',
          project: 'backend',
          language: 'Python',
          added: 300,
        },
      ]
      const failed = {
        acceptance: 0 as const,
        completed: true,
        passed: false,
        changed: true,
        referenceMatch: 0,
        tokens: 20,
        elapsedMs: 10,
        toolCalls: 1,
        modelCalls: 1,
        tools: {},
        complexity: 1,
        failures: [],
      }
      report.experiments = [
        {
          pr: 'PR',
          head: report.head,
          base: 'base',
          provider: 'offline',
          model: 'test',
          generated: report.generated,
          baselineHash: 'a',
          candidateHash: 'b',
          results: [
            {
              id: 'task',
              commits: [report.head],
              oracle: 'exact-reference',
              summary: [],
              trials: Array.from({ length: 3 }, () => [
                { ...failed, variant: 'baseline' as const },
                { ...failed, variant: 'candidate' as const },
              ]).flat(),
            },
          ],
        },
      ]
      const path = info.outputPath('mixed.html')
      writeFileSync(path, dashboard(report))
      await page.goto(pathToFileURL(path).href + '#reports/6')
      const panel = page.locator('.outcomes')
      await expect(panel).toContainText('0/3 baseline passes')
      await expect(panel.locator('h3')).toContainText('Neither variant passed')
      await page.selectOption('#persona', '#reports/5')
      await page.locator('.report-scope').click()
      await page.locator('#advanced').click()
      const impact = page.locator('#report-impact')
      await page.selectOption('#project', 'frontend')
      await expect(impact).toContainText('frontend/main.ts')
      await expect(impact).not.toContainText('backend/api.py')
      await page.selectOption('#project', 'backend')
      await expect(impact).toContainText('backend/api.py')
      await expect(impact).toContainText('300 lines')
      await expect(impact).toContainText('1 direct')
      await expect(impact).not.toContainText('frontend/main.ts')
      await page.selectOption('#language', 'TypeScript')
      await expect(impact).toContainText('No matching observations')
      await page.selectOption('#project', 'frontend')
      await expect(impact).toContainText('frontend/main.ts')
      await expect(impact.locator('.rank button')).toHaveCount(1)
      await expect(impact).toContainText('0 direct · 1 associated only')
      expect(await page.pageErrors()).toEqual([])
    })
  })

  test.describe('reviewQueue', () => {
    // Treat the shallow boundary as an activity record.
    // It cannot supply a measured before-and-after comparison.
    test('should include shallow boundaries in activity only', async ({
      page,
    }, info) => {
      const report = historyFixture()
      const [first, next] = report.commits
      assertFixture(!(!first || !next), 'Missing test revisions')
      report.commits = [
        {
          ...first,
          parents: ['parent'],
          diffUnavailable: 'shallow',
          files: [],
          added: 0,
        },
        next,
      ]
      report.head = next.id
      const path = info.outputPath('shallow.html')
      writeFileSync(path, dashboard(report))
      await page.goto(pathToFileURL(path).href + '#overview')
      await expect(page.locator('#recency')).toContainText('Shallow history')
      await expect(page.locator('#complexity-summary')).toContainText(
        'No complexity comparisons',
      )
      await expect(page.locator('#complexity')).toBeHidden()
      await expect(page.locator('#metrics strong')).toHaveText([
        '2',
        '1',
        '1',
        '0',
      ])
      for (const dimension of ['files', 'lines']) {
        await page.locator('#' + dimension + '-toggle').click()
        const rows = page.locator('#' + dimension + '-data tbody tr')
        await expect(rows.filter({ hasText: '100%' })).toHaveCount(1)
        const counts = await rows.locator('td:nth-child(2)').allTextContents()
        expect(counts.map(Number).reduce((sum, n) => sum + n, 0)).toBe(1)
      }
      await page.locator('#diff-toggle').click()
      await expect(page.locator('#diff-data tbody tr')).toHaveCount(1)
      await expect(page.locator('#diff-data')).toContainText(next.id)
      await page.locator('#viewLog').click()
      await expect(page.locator('#log')).toContainText('Diff unavailable')
      expect(await page.pageErrors()).toEqual([])
    })
  })
})
