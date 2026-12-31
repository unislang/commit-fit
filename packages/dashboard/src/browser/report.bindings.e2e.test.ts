/** @file Test report counts and line bindings against embedded data in Playwright. */

import { readHistory } from '../history.js'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { pathToFileURL } from 'node:url'
import { test, expect, type Page, type Locator } from 'playwright/test'
import {
  defaults,
  reportSchema,
  type Report,
  type Commit,
  type ChangedFile,
  type Check,
  type SbomPackage,
} from '@commit-fit/domain'
import { ok as assertFixture } from 'node:assert/strict'

test.describe('main.ts', () => {
  const directory = process.env.COMMIT_FIT_REPORT_DIR

  const url = pathToFileURL(
    directory
      ? resolve(directory, 'index.html')
      : resolve('examples/demo.html'),
  ).href

  /**
   * Format expected dashboard counts.
   * @param n - Numeric count.
   * @returns Localized count.
   */
  const fmt = (n: number) => n.toLocaleString('en-US')

  let report: Report

  type FunctionScore = {
    name: string
    before: number
    after: number
    delta: number
  }
  type Reduction = FunctionScore & { file: string; id: string; net: number }
  type Indicator = { bar: string; ink: string; fill: string }

  /**
   * Read the embedded report and any chunked history from an unexecuted page.
   * @param source - Offline page with scripting disabled.
   * @returns The validated report with its complete history.
   * @throws If the payload is missing or invalid.
   */
  async function embeddedReport(source: Page) {
    const script = source.locator('script#report[type="application/json"]')
    await expect(script).toHaveCount(1)
    const raw: unknown = JSON.parse((await script.textContent()) ?? '')
    const blocks = await source
      .locator('script[data-history]')
      .allTextContents()
    return blocks.length
      ? await readHistory(raw, blocks)
      : reportSchema.parse(raw)
  }

  /**
   * Compare the saved knowledge file with the report embedded in the page.
   * @param folder - Report directory containing knowledge.json.
   * @throws If the saved snapshot is invalid or differs from the embedded one.
   */
  function verifySnapshot(folder: string) {
    const saved: unknown = JSON.parse(
      readFileSync(resolve(folder, 'knowledge.json'), 'utf8'),
    )
    const validated = reportSchema.parse(saved)
    expect(
      isDeepStrictEqual(validated, report),
      'knowledge.json and embedded report must contain the same snapshot',
    ).toBe(true)
  }

  // Read the unexecuted payload separately. The dashboard consumes and removes it at startup.
  test.beforeAll(async ({ browser }) => {
    const source = await browser.newPage({
      javaScriptEnabled: false,
      offline: true,
    })
    try {
      await source.goto(url)
      report = await embeddedReport(source)
      if (directory) verifySnapshot(directory)
    } finally {
      await source.close()
    }
  })

  test.beforeEach(async ({ page }) => {
    await page.goto(url)
    await expect(page.locator('#repo')).toHaveText(
      report.repo + ' / ' + report.head.slice(0, 9),
    )
  })

  test.afterEach(async ({ page }) => {
    expect(await page.pageErrors()).toEqual([])
  })

  /**
   * Read displayed values from a table.
   * @param table - Table locator.
   * @returns Rows of visible cell text.
   */
  async function tableRows(table: Locator) {
    return table
      .locator('tbody tr')
      .evaluateAll((rows) =>
        rows.map((row) =>
          Array.from(row.querySelectorAll('th,td'), (cell) => cell.textContent),
        ),
      )
  }

  /**
   * Compare summary values with the selected history.
   * @param page - Playwright page.
   * @param rows - Expected commits.
   * @returns Promise resolving after assertions.
   * @throws If displayed counts differ.
   */
  async function totals(page: Page, rows: Commit[]) {
    const files = rows.flatMap((c) => c.files)
    await expect(
      page.locator('#metrics article > small:first-child'),
    ).toHaveText([
      'Commits',
      'Lines changed',
      'Unique files',
      'Flagged commits',
    ])
    await expect(page.locator('#metrics strong')).toHaveText(
      [
        rows.length,
        files.reduce((total, f) => total + f.added + f.deleted, 0),
        new Set(files.map((f) => f.path)).size,
        rows.filter((c) => c.findings.length > 0).length,
      ].map(fmt),
    )
    await expect(page.locator('#results')).toHaveText(
      fmt(rows.length) + ' of ' + fmt(report.commits.length) + ' commits',
    )
    await expect(page.locator('#navCount')).toHaveText(fmt(rows.length))
  }

  /**
   * Label one interval by its bounds, leaving the last interval open-ended.
   * @param lower - Smallest size in the interval.
   * @param upper - Largest size in the interval, or infinity.
   * @returns Displayed interval label.
   */
  function intervalLabel(lower: number, upper: number) {
    if (upper === Infinity) return fmt(lower) + '+'
    return lower === upper ? String(lower) : String(lower) + '–' + String(upper)
  }

  /**
   * Express a count as a rounded percentage of the selection.
   * @param count - Commits in one interval.
   * @param total - Commits in the selected scope.
   * @returns Displayed share, zero for an empty selection.
   */
  function share(count: number, total: number) {
    return String(total ? Math.round((100 * count) / total) : 0) + '%'
  }

  // Compute intervals independently of the dashboard's bucketing and filter functions.
  /**
   * Group source commits independently of the chart.
   * @param dimension - Unit used by each interval.
   * @param rows - Revisions included in the selected scope.
   * @returns Expected label, count and share for each interval.
   */
  function intervals(dimension: 'files' | 'lines', rows: Commit[]) {
    const bounds = (report.ranges ?? defaults.ranges)[dimension]
    const sizes = rows.map((c) =>
      dimension === 'files' ? c.files.length : c.added + c.deleted,
    )
    return [...bounds, Infinity].map((upper, index) => {
      const lower = (bounds[index - 1] ?? -1) + 1
      const count = sizes.filter((n) => n >= lower && n <= upper).length
      return [
        intervalLabel(lower, upper),
        fmt(count),
        share(count, rows.length),
      ]
    })
  }
  /**
   * Compare table intervals with independently grouped commits.
   * @param page - Playwright page.
   * @param dimension - File or line dimension.
   * @param rows - Expected commits.
   * @returns Promise resolving after assertions.
   * @throws If displayed buckets differ.
   */
  async function distribution(
    page: Page,
    dimension: 'files' | 'lines',
    rows: Commit[],
  ) {
    const expected = intervals(dimension, rows)
    const chart = page.locator('#' + dimension)
    const labels = await chart.locator('svg text').allTextContents()
    expect(labels.filter((text) => text.includes(' · '))).toEqual(
      expected.map(([, n, share]) => String(n) + ' · ' + String(share)),
    )
    const toggle = page.locator('#' + dimension + '-toggle')
    await toggle.click()
    const table = page.locator('#' + dimension + '-data table')
    await expect(chart).toBeHidden()
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await expect(table.getByRole('columnheader')).toHaveText([
      dimension === 'files' ? 'Files' : 'Lines',
      'Commits',
      'Share',
    ])
    expect(await tableRows(table)).toEqual(expected)
    await toggle.click()
    await expect(chart).toBeVisible()
  }

  /**
   * Read the independent row indicator and the neutral text badge at the rendered viewport.
   * @param row - One visible evidence item.
   * @returns The bar color and badge colors for comparison with the active guide.
   * @throws If a row has no label or its indicator is hidden or misplaced.
   */
  async function rowIndicator(row: Locator) {
    return row.evaluate((item) => {
      const bar = getComputedStyle(item, '::before')
      const badge = item.querySelector('.review-badge')
      const faults = [
        bar.left !== '0px',
        parseFloat(bar.borderLeftWidth) < 4,
        parseFloat(bar.height) < item.clientHeight / 2,
        bar.borderLeftStyle === 'none',
      ]
      if (!badge || faults.includes(true))
        throw Error('Expected a visible left bar beside the review evidence')
      const label = getComputedStyle(badge)
      return {
        bar: bar.borderLeftColor,
        ink: label.color,
        fill: label.backgroundColor,
      }
    })
  }

  /**
   * Inspect rendered controls in the browser, using no test-runner state.
   * @returns Duplicate IDs and unresolved control references.
   */
  function documentReferences() {
    const ids = Array.from(document.querySelectorAll('[id]'), (n) => n.id)
    const refs = Array.from(
      document.querySelectorAll(
        '[aria-controls],[aria-labelledby],[aria-describedby],[for],[popovertarget]',
      ),
    ).flatMap((node) =>
      [
        'aria-controls',
        'aria-labelledby',
        'aria-describedby',
        'for',
        'popovertarget',
      ].flatMap((key) => node.getAttribute(key)?.split(/\s+/) ?? []),
    )
    const unique = new Set(ids)
    return {
      duplicates: ids.length - unique.size,
      missing: refs.filter((id) => !unique.has(id)),
    }
  }

  test.describe('pageNavigation', () => {
    // Exercise each navigation entry as a separate trace step.
    // A stale active tab can otherwise mask a wrong heading.
    test('should show a single active route and matching heading', async ({
      page,
    }) => {
      const routes = [
        ['home', 'overview', 'Repository overview'],
        ['trends', 'trends', 'Time explorer'],
        ['health', 'health', 'Repository health'],
        ['reports', 'reports', 'Role reports'],
        ['projects', 'projects', 'Project inventory'],
        ['changes', 'changes', 'Change log'],
      ] as const
      for (const [link, panel, title] of routes) {
        await test.step(title, async () => {
          await page.locator('#' + link + 'Link').click()
          await expect(page.getByRole('heading', { level: 1 })).toHaveText(
            title,
          )
          await expect(page.locator('nav [aria-current="page"]')).toHaveId(
            link + 'Link',
          )
          await expect(
            page.locator(
              '#overview:visible,#trends:visible,#health:visible,#reports:visible,#projects:visible,#changes:visible',
            ),
          ).toHaveId(panel)
          const issues = await page.evaluate(documentReferences)
          expect(issues).toEqual({ duplicates: 0, missing: [] })
        })
      }
    })
  })

  test.describe('activityTrack', () => {
    // Compute buckets directly from the embedded commits.
    // Repeat with an author selection and with no matches before resetting.
    test('should bind overview counts and ranges to the same commits', async ({
      page,
    }) => {
      const { commits } = report
      expect(new Set(commits.map((c) => c.id)).size, 'unique commit IDs').toBe(
        commits.length,
      )
      for (const c of commits) {
        expect(
          c.files.reduce((sum, f) => sum + f.added, 0),
          c.id + ' additions',
        ).toBe(c.added)
        expect(
          c.files.reduce((sum, f) => sum + f.deleted, 0),
          c.id + ' deletions',
        ).toBe(c.deleted)
      }
      const authors = [...new Set(commits.map((c) => c.author))].sort()
      expect(
        await page
          .locator('#author option')
          .evaluateAll((options) =>
            options.map((o) => o.getAttribute('value')),
          ),
      ).toEqual(['', ...authors])
      /**
       * Check totals and both volume distributions.
       * @param rows - Expected filtered commits.
       * @returns Promise resolving after all comparisons.
       * @throws If any data binding differs.
       */
      async function validate(rows: Commit[]) {
        await totals(page, rows)
        await distribution(page, 'files', rows)
        await distribution(page, 'lines', rows)
      }
      await validate(commits)
      for (const author of authors.slice(0, 1)) {
        await page.selectOption('#author', author)
        const filtered = commits.filter((c) => c.author === author)
        await validate(filtered)
        await page.locator('#viewLog').click()
        await expect(page.locator('#changes')).toBeVisible()
        await expect(
          page.locator('#log > details > summary b .mono'),
        ).toHaveText(
          filtered
            .slice(-50)
            .reverse()
            .map((c) => c.id.slice(0, 9)),
        )
        await page.locator('#homeLink').click()
        await expect(page.locator('#author')).toHaveValue(author)
      }
      await page
        .locator('#filters input')
        .fill('no-such-commit-' + crypto.randomUUID())
      await totals(page, [])
      await expect(page.locator('#selection-empty')).toBeVisible()
      await expect(page.locator('#distributions')).toBeHidden()
      await page.locator('#selection-empty button').click()
      await expect(page.locator('#selection-empty')).toBeHidden()
      await expect(page.locator('#distributions')).toBeVisible()
      await totals(page, commits)
    })
  })

  /**
   * Check either the no-data message or the latest page in timestamp order.
   * @param page - Active browser page.
   * @param table - Visible diff table.
   * @param chronological - Commit window sorted by commit date.
   * @returns Completion of the table comparison.
   */
  async function verifyDiffTable(
    page: Page,
    table: Locator,
    chronological: Commit[],
  ) {
    if (!chronological.length) {
      await expect(page.locator('#diff-data')).toHaveText('No matching commits')
      return
    }
    await expect(table.getByRole('columnheader')).toHaveText([
      'Commit',
      'Date',
      'Author',
      'Summary',
      'Files',
      'Added',
      'Deleted',
    ])
    expect(await tableRows(table)).toEqual(
      chronological.map((c) => [
        c.id,
        (c.committedAt ?? c.date).slice(0, 10),
        c.name,
        c.summary,
        fmt(c.files.length),
        fmt(c.added),
        fmt(c.deleted),
      ]),
    )
  }

  /**
   * Format binary files without implying that their line counts are measured.
   * @param file - Changed file from the report.
   * @returns Full text of the diff summary line.
   */
  function fileLabel(file: ChangedFile) {
    const size = file.binary
      ? 'binary'
      : `+${fmt(file.added)} −${fmt(file.deleted)}`
    return `${size} ${file.path}`
  }

  test.describe('changeFiles', () => {
    // Use the table as the entry point.
    // Compare the opened revision, its file counts and each visible old/new line span with the source payload.
    test('should open the exact revision and file totals from the diff table', async ({
      page,
    }) => {
      const chronological = [...report.commits]
        .sort(
          (a, b) =>
            Date.parse(a.committedAt ?? a.date) -
            Date.parse(b.committedAt ?? b.date),
        )
        .slice(-100)
      await page.locator('#diff-toggle').click()
      const table = page.locator('#diff-data table')
      await verifyDiffTable(page, table, chronological)
      const selected =
        chronological.find((c) => c.files.some((f) => f.ranges.length > 0)) ??
        chronological[0]
      for (const target of [selected].filter((c) => c !== undefined)) {
        await table
          .getByRole('button', { name: 'Filter by ' + target.id, exact: true })
          .click()
        await verifyOpenRevision(page, target)
      }
    })
  })

  /**
   * Format an expected line interval.
   * @param start - First line.
   * @param count - Line count.
   * @returns Inclusive interval label.
   */
  function span(start: number, count: number) {
    if (!count) return '—'
    return count === 1
      ? String(start)
      : String(start) + '–' + String(start + count - 1)
  }

  /**
   * Compare the open change log record and its visible file spans with one revision.
   * @param page - Active browser page showing the change log.
   * @param target - Revision expected to be open.
   * @returns Completion of the revision and file comparisons.
   */
  async function verifyOpenRevision(page: Page, target: Commit) {
    const row = page.locator('#log > details[open]')
    await expect(row).toHaveCount(1)
    await expect(row).toContainText(target.id + ' · ' + target.subject)
    await expect(row.locator('summary .tag')).toHaveText(target.tags ?? [])
    const files = row.locator('.fileChange')
    await expect(files).toHaveCount(Math.min(20, target.files.length))
    for (const [i, file] of target.files.slice(0, 20).entries()) {
      const item = files.nth(i)
      await expect(item.locator('p.mono')).toHaveText(fileLabel(file))
      await expect(
        item.locator('.range').filter({ hasText: /^Old / }),
      ).toHaveText(
        file.ranges
          .slice(0, 20)
          .map(
            (r) =>
              'Old ' +
              span(r.oldStart, r.deleted) +
              ' → New ' +
              span(r.newStart, r.added),
          ),
      )
    }
  }

  test.describe('changeLog', () => {
    // Move pages with the keyboard after opening a revision.
    // The focused control and the open revision must survive the redraw.
    test('should preserve the active commit and keyboard focus during paging', async ({
      page,
    }) => {
      test.skip(
        report.commits.length <= 50,
        'Paging requires more than one page of changes',
      )
      await page.locator('#viewLog').click()
      const rows = page.locator('#log > details')
      await expect(rows).toHaveCount(50)
      const open = rows.first()
      await open.locator('summary').first().click()
      const more = page.locator('#more')
      await more.focus()
      await more.press('Enter')
      await expect(rows).toHaveCount(Math.min(report.commits.length, 100))
      await expect(open).toHaveJSProperty('open', true)
      const next = rows.nth(50).locator('summary').first()
      await expect(next).toBeFocused()
      await expect(next).toContainText(
        String(report.commits.at(-51)?.id.slice(0, 9)),
      )
    })
  })

  /**
   * Read the configured predicates from either supported logical operator.
   * @param check - Health check attached to this row.
   * @returns Predicates in display order.
   */
  function criteria(check: Check) {
    return 'all' in check.conditions
      ? check.conditions.all
      : check.conditions.any
  }

  /**
   * Confirm the correct advice appears on checks needing review.
   * @param row - Expanded row.
   * @param check - Diagnostic backing that row.
   * @returns Completion of any required action assertion.
   */
  async function verifyRecommendation(row: Locator, check: Check) {
    if (check.status === 'review')
      await expect(row.locator('.check-body p')).toHaveText(check.action)
  }

  const operators = {
    equal: '=',
    notEqual: '≠',
    greaterThan: '>',
    greaterThanInclusive: '≥',
    lessThan: '<',
    lessThanInclusive: '≤',
  }

  /**
   * Expand one health check with the keyboard and compare its criteria and evidence.
   * @param row - Disclosure for this check.
   * @param check - Diagnostic backing that row.
   * @returns Completion of the comparisons, with the row collapsed again.
   */
  async function verifyCheck(row: Locator, check: Check) {
    const summary = row.locator('summary')
    await expect(summary.locator('b')).toHaveText(check.title)
    await expect(summary.locator('span')).toHaveClass('status-' + check.status)
    await summary.press('Enter')
    const table = row.getByRole('table', { name: check.title + ' criteria' })
    await expect(table.getByRole('columnheader')).toHaveText([
      'Measure',
      'Review if',
      'Observed',
    ])
    const terms = criteria(check)
    expect(await tableRows(table)).toEqual(
      terms.map((t) => [
        t.fact,
        operators[t.operator] + ' ' + String(t.value),
        String(check.observations[t.fact]?.value ?? 'Unknown'),
      ]),
    )
    await verifyRecommendation(row, check)
    const ids = terms.flatMap((t) =>
      (check.observations[t.fact]?.examples ?? [])
        .slice(0, 20)
        .flatMap((e) => (e.commit ? [e.commit.slice(0, 9)] : [])),
    )
    await expect(row.locator('.check-evidence button .mono')).toHaveText(ids)
    await summary.press('Enter')
    await expect(table).toBeHidden()
  }

  /**
   * Filter the checks by each state and compare the visible titles.
   * @param page - Current health view.
   * @param rows - Disclosures for the visible checks.
   * @param checks - All health checks in the report.
   * @returns Completion of the three filter comparisons.
   */
  async function verifyStateFilter(page: Page, rows: Locator, checks: Check[]) {
    for (const state of ['review', 'unknown', 'clear']) {
      await page
        .getByRole('combobox', { name: 'Show checks' })
        .selectOption(state)
      await expect(rows.locator('summary b')).toHaveText(
        checks
          .filter((c) => c.status === state)
          .slice(0, 20)
          .map((c) => c.title),
      )
    }
  }

  test.describe('showHealth', () => {
    // Expand each health check with Enter.
    // Match thresholds and example IDs to that check before filtering by state.
    test('should bind criteria, actions and evidence to their own checks', async ({
      page,
    }) => {
      await page.locator('#healthLink').click()
      const checks = report.health ?? []
      const rows = page.locator('.diagnostics details')
      await expect(rows).toHaveCount(Math.min(20, checks.length))
      const ordered = ['review', 'unknown', 'clear'].flatMap((state) =>
        checks.filter((c) => c.status === state),
      )
      for (const [index, check] of ordered.slice(0, 20).entries())
        await verifyCheck(rows.nth(index), check)
      await verifyStateFilter(page, rows, checks)
    })
  })

  /**
   * Sum changed lines per folder directly from the embedded commits.
   * @returns Lines added and deleted, keyed by folder.
   */
  function folderTotals() {
    const folders = new Map<string, number>()
    for (const file of report.commits.flatMap((c) => c.files))
      folders.set(
        file.folder,
        (folders.get(file.folder) ?? 0) + file.added + file.deleted,
      )
    return folders
  }

  test.describe('fileMap', () => {
    // Start with the map totals and follow a file into its detail view.
    // Keep the file controls tied to that selection.
    test('should retain map totals and file controls on drill-down', async ({
      page,
    }) => {
      const map = page.locator('#exploreHome')
      const folders = folderTotals()
      test.skip(!folders.size, 'The report has no files')
      await map
        .getByRole('combobox', { name: 'Group by' })
        .selectOption('Folder')
      await map
        .getByRole('combobox', { name: 'Measure' })
        .selectOption('Lines changed')
      const label = await map.locator('.inspector h3').innerText()
      const count = folders.get(label)
      assertFixture(
        !(count === undefined),
        'Selected folder is absent from Git data',
      )
      expect(count).toBe(
        [...folders.values()].reduce((largest, n) => Math.max(largest, n), 0),
      )
      await expect(map.locator('.inspector dd').nth(2)).toHaveText(fmt(count))
      await expect(
        map.getByRole('button', {
          name: label + ' · ' + fmt(count) + ' Lines changed',
          exact: true,
        }),
      ).toHaveCount(1)
      await map.getByRole('button', { name: 'Break down' }).click()
      const path = await map.locator('.inspector h3').innerText()
      const files = report.commits.flatMap((c) =>
        c.files.filter((file) => file.path === path && file.folder === label),
      )
      expect(files.length).toBeGreaterThan(0)
      await expect(map.locator('.inspector dd').nth(2)).toHaveText(
        fmt(files.reduce((sum, file) => sum + file.added + file.deleted, 0)),
      )
    })
  })

  /**
   * Match each reduction to its threshold category.
   * @param review - Whether complexity remains at or above the limit.
   * @returns Expected review badge.
   */
  function reviewLabel(review: boolean) {
    return review ? 'Still needs review' : 'Below threshold'
  }

  /**
   * Preserve the sign of increases in the complexity ledger.
   * @param delta - Net complexity change.
   * @returns Displayed signed count.
   */
  function signedChange(delta: number) {
    return delta > 0 ? `+${delta.toString()}` : String(delta)
  }

  /**
   * Exercise available categories and ensure empty ones are disabled.
   * @param panel - Active reduction list.
   * @param remaining - Reductions still over the threshold.
   * @param total - Total reductions.
   * @returns Completion of both category checks.
   */
  async function verifyReviewFilters(
    panel: Locator,
    remaining: number,
    total: number,
  ) {
    for (const [index, expected] of [remaining, total - remaining].entries()) {
      const button = panel.locator('.review-filters button').nth(index)
      if (!expected) {
        await expect(button).toBeDisabled()
        continue
      }
      await button.press('Enter')
      await expect(panel.locator('li')).toHaveCount(Math.min(5, expected))
      await expect(panel.locator('.review-badge').first()).toHaveText(
        reviewLabel(index === 0),
      )
      await button.press('Space')
    }
  }

  test.describe('reviewEvidence', () => {
    // Compare colors against the displayed guide and bar lengths against the threshold.
    // Then open the revision behind the first reduction.
    test('should link review evidence to the correct change', async ({
      page,
    }) => {
      const count = report.commits.reduce(
        (sum, c) => sum + c.findings.length,
        0,
      )
      test.skip(!count, 'The scan has no review findings')
      await page.locator('#healthLink').click()
      const panel = page.locator('.review-queue')
      const findings = panel.getByRole('button', {
        name: 'Findings ' + String(count),
        exact: true,
      })
      await expect(findings).toHaveAttribute('aria-pressed', 'true')
      const buckets = panel.locator('.review-filters button')
      const displayed = await buckets.locator('span').allTextContents()
      expect(displayed.map(Number).reduce((a, b) => a + b, 0)).toBe(count)
      expect(Number(displayed[0])).toBe(
        report.commits
          .flatMap((c) => c.findings)
          .filter((f) => f.severity === 'high').length,
      )
      const filter = panel.locator('.review-filters button:enabled').first()
      await filter.press('Enter')
      await expect(filter).toHaveAttribute('aria-pressed', 'true')
      const indicator = await rowIndicator(panel.locator('li').first())
      expect(
        await filter.evaluate(
          (button) => getComputedStyle(button, '::after').backgroundImage,
        ),
      ).toContain(indicator.bar)
      await expect(
        panel.locator('.review-pages [role="status"]'),
      ).toContainText('of ' + (await filter.locator('span').innerText()))
      await filter.press('Space')
      await expect(filter).toHaveAttribute('aria-pressed', 'false')
      const reductions = panel.getByRole('button', {
        name: /^Complexity reductions /,
      })
      const threshold = reviewThreshold()
      const changes = reductionChanges(threshold)
      const remaining = changes.filter((fn) => fn.after >= threshold)
      await expect(reductions).toHaveText(
        'Complexity reductions ' + String(changes.length),
      )
      await expect(reductions).toBeEnabled({ enabled: changes.length > 0 })
      for (const first of changes.slice(0, 1)) {
        await reductions.click()
        await verifyRowSignals(panel, changes, threshold, indicator)
        await expect(panel.locator('.review-filters button span')).toHaveText([
          String(remaining.length),
          String(changes.length - remaining.length),
        ])
        await verifyReviewFilters(panel, remaining.length, changes.length)
        const item = panel.locator('li').first()
        await verifyReductionChart(item, first, threshold)
        await verifyReductionLedger(item, first)
        await item.getByRole('button').click()
        await expect(page.locator('#log > details[open]')).toContainText(
          first.id,
        )
      }
    })
  })

  /**
   * Read the configured function review score, falling back to the product default.
   * @returns Inclusive complexity review threshold.
   */
  function reviewThreshold() {
    return (
      report.reporting?.functionComplexity ??
      defaults.reporting.functionComplexity
    )
  }

  /**
   * Recognise a surviving named function, excluding callbacks and repeated names.
   * @param fn - Function measurement from one changed file.
   * @returns Whether the function still exists under a plain name.
   */
  function surviving(fn: FunctionScore) {
    return fn.after > 0 && !/[()]| #/.test(fn.name)
  }

  /**
   * Recognise a reduction that started at or above the review threshold.
   * @param fn - Function measurement from one changed file.
   * @param threshold - Inclusive complexity review threshold.
   * @returns Whether the dashboard should list the reduction.
   */
  function reduced(fn: FunctionScore, threshold: number) {
    return fn.before >= threshold && fn.delta < 0 && surviving(fn)
  }

  /**
   * Derive the expected reductions independently of the dashboard, largest first.
   * @param threshold - Inclusive complexity review threshold.
   * @returns Function reductions with their file, revision and net file change.
   */
  function reductionChanges(threshold: number): Reduction[] {
    return report.commits
      .filter((c) => c.parents.length === 1)
      .flatMap((c) =>
        c.files.flatMap((f) =>
          (f.complexity?.functions ?? [])
            .filter((fn) => reduced(fn, threshold))
            .map((fn) => ({
              ...fn,
              file: f.path,
              id: c.id,
              net: f.complexity?.delta ?? 0,
            })),
        ),
      )
      .sort((a, b) => a.delta - b.delta)
  }

  /**
   * Compare each visible row's left bar with the guide and its badge with the findings view.
   * @param panel - Active reduction list.
   * @param changes - Expected reductions in display order.
   * @param threshold - Inclusive complexity review threshold.
   * @param indicator - Badge colors observed on a finding row.
   * @returns Completion of the color comparisons.
   */
  async function verifyRowSignals(
    panel: Locator,
    changes: Reduction[],
    threshold: number,
    indicator: Indicator,
  ) {
    const guideColors = await panel
      .locator('.review-guide span')
      .evaluateAll((keys) =>
        keys.map((key) => getComputedStyle(key).borderLeftColor),
      )
    expect(new Set(guideColors).size).toBe(2)
    for (const [index, change] of changes.slice(0, 5).entries()) {
      const signal = await rowIndicator(panel.locator('li').nth(index))
      expect(signal.bar).toBe(
        guideColors[Number(change.after < threshold && change.net <= 0)],
      )
      expect(signal.ink).toBe(indicator.ink)
      expect(signal.fill).toBe(indicator.fill)
    }
  }

  /**
   * Compare the first reduction's scores, badge and bar geometry with the threshold.
   * @param item - First visible reduction row.
   * @param first - Expected largest reduction.
   * @param threshold - Inclusive complexity review threshold.
   * @returns Completion of the chart comparisons.
   */
  async function verifyReductionChart(
    item: Locator,
    first: Reduction,
    threshold: number,
  ) {
    await expect(item.locator('.review-bar b')).toHaveText([
      String(first.before),
      String(first.after),
    ])
    await expect(item.locator('.review-badge')).toHaveText(
      reviewLabel(first.after >= threshold),
    )
    await expect(item.locator('.review-marker')).toHaveText(
      'Review ≥ ' + String(threshold),
    )
    const geometry = await item
      .locator('.review-track')
      .last()
      .evaluate((track) => ({
        length: track.getBoundingClientRect().width,
        bar: track.firstElementChild?.getBoundingClientRect().width ?? 0,
        line: parseFloat(getComputedStyle(track).getPropertyValue('--limit')),
      }))
    const maximum = Math.max(threshold, first.before, first.after)
    expect(geometry.length).toBeGreaterThan(0)
    expect(geometry.bar / geometry.length).toBeCloseTo(first.after / maximum, 2)
    expect(geometry.line / 100).toBeCloseTo(threshold / maximum, 4)
  }

  /**
   * Compare the first reduction's file ledger and source labels with the report.
   * @param item - First visible reduction row.
   * @param first - Expected largest reduction.
   * @returns Completion of the ledger comparisons.
   */
  async function verifyReductionLedger(item: Locator, first: Reduction) {
    await expect(item.locator('.review-file dd')).toHaveText(
      [first.delta, first.net - first.delta, first.net].map(signedChange),
    )
    await expect(item).toContainText(first.file)
    await expect(item).toContainText(first.name)
    await expect(item).toContainText(
      `Net file change ${signedChange(first.net)}`,
    )
  }

  test.describe('projectTree', () => {
    // Partition shared commits by project root before checking cards.
    // Drill into a populated project and verify its scoped totals.
    test('should display manifest inventory and scope each drill-down', async ({
      page,
    }) => {
      await page.locator('#projectsLink').click()
      const projects = (report.projects ?? []).slice(0, 12)
      const cards = page.locator('#projects article')
      await expect(cards).toHaveCount(projects.length)
      const history = projectHistory()
      const observed = await cards.evaluateAll((nodes) =>
        nodes.map((card) => {
          const [name, tools, manifests, action] = [
            'h2',
            'p',
            'small',
            'button',
          ].map((tag) => card.querySelector(tag)?.textContent)
          const disabled = card.querySelector('button')?.disabled
          return { name, tools, manifests, action, disabled }
        }),
      )
      expect(observed).toEqual(
        projects.map((p) => {
          const count = projectCommits(history, p.root).length
          return {
            name: p.root === '.' ? 'Repository root' : p.root,
            tools: [...p.ecosystems, ...p.managers, ...p.tools].join(' · '),
            manifests: p.manifests.join(' · '),
            action: 'Explore changes (' + fmt(count) + ')',
            disabled: count === 0,
          }
        }),
      )
      for (const [index, selected] of Array.from(projects.entries())
        .filter(([, project]) => history.has(project.root))
        .slice(0, 1)) {
        await cards.nth(index).getByRole('button').click()
        await expect(page.locator('#overview')).toBeVisible()
        await totals(page, projectCommits(history, selected.root))
        await expect(page.locator('#chips')).toContainText(
          'Project · ' + selected.root,
        )
      }
    })
  })

  /**
   * Name the project root that owns a changed file.
   * @param file - Changed file from the report.
   * @returns Recorded project root, or the repository root.
   */
  function projectRoot(file: ChangedFile) {
    return file.project ?? '.'
  }

  /**
   * Restrict one commit to the files and findings of a single project.
   * @param commit - Revision touching one or more projects.
   * @param root - Project root to keep.
   * @returns The commit as the dashboard scopes it for that project.
   */
  function scopedCommit(commit: Commit, root: string): Commit {
    const files = commit.files.filter((f) => projectRoot(f) === root)
    return {
      ...commit,
      files,
      findings: commit.findings.filter(
        (f) =>
          !f.location || files.some((file) => file.path === f.location?.path),
      ),
    }
  }

  /**
   * Read the commits recorded for a project.
   * @param history - Scoped commits keyed by project root.
   * @param root - Project root.
   * @returns Scoped commits in report order, empty for an untouched project.
   */
  function projectCommits(history: Map<string, Commit[]>, root: string) {
    return history.get(root) ?? []
  }

  /**
   * Partition shared commits by project root independently of the dashboard.
   * @returns Scoped commits keyed by project root, in report order.
   */
  function projectHistory() {
    const history = new Map<string, Commit[]>()
    const scoped = report.commits.flatMap((commit) =>
      [...new Set(commit.files.map(projectRoot))].map(
        (root) => [root, scopedCommit(commit, root)] as const,
      ),
    )
    for (const [root, commit] of scoped) {
      const list = projectCommits(history, root)
      list.push(commit)
      history.set(root, list)
    }
    return history
  }

  /**
   * Convert a package snapshot to the visible column order.
   * @param p - One inventory record.
   * @returns Expected values in one row.
   */
  function packageRow(p: SbomPackage) {
    return [
      p.name,
      p.ecosystem,
      known(p.version),
      known(p.license),
      p.direct ? 'Yes' : 'Unconfirmed',
      String(p.requiredBy),
      String(p.requires),
    ]
  }

  /**
   * Show a placeholder for package metadata that the scan could not determine.
   * @param value - Recorded version or license, when present.
   * @returns The recorded text, or the unknown placeholder.
   */
  function known(value: string | undefined) {
    return value ?? 'Unknown'
  }

  /**
   * Read the package inventory from the embedded report.
   * @returns Recorded packages, empty when no inventory was scanned.
   */
  function sbomPackages() {
    return report.sbom?.packages ?? []
  }

  /**
   * Inspect visible package columns and the first page of each filtered inventory.
   * @param page - Current health view.
   * @param packages - Inventory table region.
   * @returns Completion of the inventory checks.
   */
  async function verifyPackages(page: Page, packages: Locator) {
    const inventory = sbomPackages()
    if (!inventory.length) {
      await expect(packages).toBeHidden()
      return
    }
    await expect(packages.getByRole('columnheader')).toHaveText([
      'Package',
      'Ecosystem',
      'Version',
      'License',
      'Direct link',
      'Required by',
      'Requires',
    ])
    for (const [choice, items] of [
      ['All packages', inventory],
      ['Missing license', inventory.filter((p) => !p.license)],
      ['Direct link', inventory.filter((p) => p.direct)],
    ] as const) {
      await page
        .getByRole('combobox', { name: 'Filter packages' })
        .selectOption({ label: choice })
      expect(await tableRows(packages)).toEqual(
        items.slice(0, 20).map(packageRow),
      )
      await expect(packages).toBeVisible({ visible: items.length > 0 })
    }
  }

  /**
   * Read the secret comparison attached to the automation scan.
   * @returns Key comparison, when the scan recorded one.
   */
  function keyComparison() {
    return report.automation?.comparison
  }

  /**
   * Read the compared secret metadata from the embedded report.
   * @returns Recorded keys, empty when no comparison was scanned.
   */
  function comparedKeys() {
    return keyComparison()?.keys ?? []
  }

  /**
   * Exercise the secret age filter without logging sensitive key names.
   * @param page - Current health view.
   * @param keys - Metadata table region.
   * @returns Completion of the key comparison checks.
   */
  async function verifyKeys(page: Page, keys: Locator) {
    const tokens = comparedKeys()
    if (!tokens.length) {
      await expect(keys).toBeHidden()
      return
    }
    await expect(keys.getByRole('columnheader')).toHaveText([
      'Key name',
      'Actions updated',
      'Dependabot updated',
      'Comparison',
    ])
    for (const label of ['All keys', 'Dependabot older']) {
      await page
        .getByRole('combobox', { name: 'Filter keys' })
        .selectOption({ label })
      const matches = tokens.filter(
        (k) => label === 'All keys' || k.state === label,
      )
      const expected = matches
        .slice(0, 20)
        .map((k) => [k.name, k.actions ?? '—', k.dependabot ?? '—', k.state])
      expect(
        isDeepStrictEqual(await tableRows(keys), expected),
        'Key metadata rows should match the selected comparison',
      ).toBe(true)
    }
  }

  test.describe('evidenceBrowser', () => {
    // Filter the package and key tables independently.
    // Compare only key metadata and avoid exposing names in failure diagnostics.
    test('should keep dependency and secret metadata aligned with filters', async ({
      page,
    }) => {
      await page.locator('#healthLink').click()
      const packages = page.getByRole('region', { name: 'packages table' })
      const keys = page.getByRole('region', { name: 'keys table' })
      await verifyPackages(page, packages)
      await verifyKeys(page, keys)
    })
  })
})
