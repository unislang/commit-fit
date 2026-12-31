/** @file Test responsive navigation, accessibility and portfolio bindings in Playwright. */

import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { writeFileSync, renameSync, readFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type * as axeCore from 'axe-core'
import { test, expect, type Page } from 'playwright/test'
import {
  portfolioSchema,
  reportSchema,
  type PortfolioRepository,
} from '@commit-fit/domain'

declare global {
  interface Window {
    axe: typeof axeCore
  }
}

test.describe('navigation.ts', () => {
  test.afterEach(async ({ page }) => {
    expect(await page.pageErrors()).toEqual([])
  })

  /**
   * Load a local report and make the accessibility audit available.
   * @param page - Playwright page.
   * @param path - HTML report path.
   * @returns Promise resolving when the fixture is ready.
   * @throws On page or script loading failure.
   */
  async function openReport(page: Page, path = 'examples/demo.html') {
    await page.goto(pathToFileURL(resolve(path)).href)
    await page.addScriptTag({
      path: resolve('node_modules/axe-core/axe.min.js'),
    })
  }

  /**
   * Assert the active view passes the configured accessibility checks.
   * @param page - Playwright page.
   * @returns Promise resolving after the audit.
   * @throws When disallowed violations occur.
   */
  async function audit(page: Page) {
    const violations = await page.evaluate(async () => {
      const results = await window.axe.run({
        runOnly: {
          type: 'tag',
          values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'],
        },
      })
      return results.violations.map((v) => [
        v.id,
        v.nodes[0]?.target,
        v.nodes[0]?.failureSummary,
      ])
    })
    assert.deepEqual(
      violations,
      [],
      page.url() + ' ' + JSON.stringify(violations),
    )
  }

  /**
   * Measure, inside the page, the focused element against the sticky regions.
   * @returns Viewport fit, focused text and vertical edges; a missing element measures as NaN so comparisons fail.
   */
  function focusLayout() {
    /**
     * Read the vertical edges of an element.
     * @param node - Element to measure, if present.
     * @returns Top and bottom edges, or NaN when the element is missing.
     */
    const edges = (node: Element | null) => {
      if (!node) return { top: Number.NaN, bottom: Number.NaN }
      const box = node.getBoundingClientRect()
      return { top: box.top, bottom: box.bottom }
    }
    const focused = document.activeElement
    return {
      text: focused ? focused.textContent : null,
      fits: document.body.scrollWidth <= innerWidth,
      height: innerHeight,
      target: edges(focused),
      header: edges(document.querySelector('header')),
      controls: edges(document.querySelector('.time-controls')),
    }
  }

  /**
   * Create one committed TypeScript file in a new local repository.
   * @param base - Directory holding the repositories.
   * @param dir - Repository directory and owner name.
   * @throws On Git failure.
   */
  function seedRepository(base: string, dir: string) {
    /**
     * Run Git beside the repositories.
     * @param args - Git arguments.
     * @returns Command output.
     * @throws On Git failure.
     */
    const git = (...args: string[]) =>
      execFileSync('git', args, { cwd: base, stdio: 'pipe' })
    const identity = ['user.email=user@example.org', 'user.name=Demo']
    const config = [...identity, 'commit.gpgsign=false'].flatMap((entry) => [
      '-c',
      entry,
    ])
    git('init', '-q', '-b', 'main', dir)
    writeFileSync(
      join(base, dir, 'index.ts'),
      'export const owner = "' + dir + '"',
    )
    git('-C', dir, 'add', 'index.ts')
    git('-C', dir, ...config, 'commit', '-qm', 'feat: add ' + dir)
  }

  /**
   * Read and validate the saved report of one portfolio member.
   * @param base - Portfolio output directory.
   * @param key - Repository key.
   * @returns Parsed report.
   * @throws For missing or invalid output.
   */
  function memberReport(base: string, key: string) {
    const path = join(base, 'portfolio', 'repositories', key, 'knowledge.json')
    return reportSchema.parse(JSON.parse(readFileSync(path, 'utf8')))
  }

  /**
   * Compare one portfolio card and its link against the saved member report.
   * @param page - Playwright page.
   * @param base - Portfolio output directory.
   * @param member - Portfolio entry under test.
   * @returns Promise resolving after the assertions.
   * @throws When the card disagrees with the report.
   */
  async function verifyMember(
    page: Page,
    base: string,
    member: PortfolioRepository,
  ) {
    const data = memberReport(base, member.key)
    const flagged = data.commits.filter((c) => c.findings.length).length
    expect(member.commits).toBe(data.commits.length)
    expect(member.flagged).toBe(flagged)
    const link = page.getByRole('link', {
      name: member.owner + '/' + member.name,
      exact: true,
    })
    await expect(link).toHaveAttribute(
      'href',
      'repositories/' + member.key + '/index.html',
    )
    const card = page.locator('.portfolio-list article').filter({ has: link })
    await expect(card).toContainText(data.head.slice(0, 9))
    await expect(card.locator('dd')).toHaveText(
      [
        data.commits.length,
        flagged,
        data.commits.reduce((total, c) => total + c.added + c.deleted, 0),
        data.profiles.length,
      ].map(String),
    )
  }

  test.describe('rolePicker', () => {
    // Scan each rendered state with axe, including the controls hidden until expansion.
    // Check keyboard reachability separately.
    test('should audit each persona, expanded contributor and inventory with axe', async ({
      page,
    }) => {
      await openReport(page)
      await page.locator('#people summary').first().press('Enter')
      await page.locator('.profile-tools').waitFor()
      const positions = await page
        .locator('#people .profile-stats')
        .evaluateAll((rows) => rows.map((r) => r.getBoundingClientRect().x))
      assert.ok(positions.length > 1)
      assert.equal(new Set(positions).size, 1)
      await audit(page)
      await page.setViewportSize({ width: 320, height: 860 })
      await expect
        .poll(
          async () => {
            const layout = await page.evaluate(focusLayout)
            return [
              layout.fits,
              layout.target.top >= layout.header.bottom,
              layout.target.bottom <= layout.height,
            ]
          },
          { timeout: 30_000 },
        )
        .toEqual([true, true, true])
      assert.ok(
        await page
          .locator('#people caption')
          .first()
          .evaluate((c) => c.getBoundingClientRect().height < 55),
      )
      await audit(page)
      const mapAction = page.locator('.map-actions button').last()
      await page.locator('.map-actions').evaluate((area) => {
        area.scrollIntoView({ block: 'start' })
      })
      await mapAction.focus()
      await expect(mapAction).toBeInViewport({ ratio: 1 })
      await audit(page)
      await page.setViewportSize({ width: 1320, height: 1080 })
      for (let i = 1; i <= 6; i++) {
        await page.selectOption('#persona', '#reports/' + String(i))
        await expect(page.locator('#reportsLink')).toHaveAttribute(
          'href',
          '#reports/' + String(i),
        )
        await expect(page.locator('#reports .brief').first()).toBeVisible()
        await audit(page)
      }
      await page.locator('#projectsLink').click()
      await page.locator('#projects').waitFor()
      await audit(page)
      await page
        .locator('#projects article button:enabled')
        .first()
        .press('Enter')
      await page.locator('#overview').waitFor()
      assert.match(await page.locator('#chips').innerText(), /Project/)
      await page.locator('#healthLink').click()
      await page.locator('#health').waitFor()
      await page.locator('#health .diagnostics summary').first().press('Enter')
      /**
       * Measure a visible element’s horizontal alignment.
       * @param selector - CSS selector.
       * @returns Left edge of the element.
       */
      const left = async (selector: string) =>
        page
          .locator(selector)
          .first()
          .evaluate((n) => n.getBoundingClientRect().left)
      assert.equal(
        await left('.diagnostics summary b'),
        await left('.check-body'),
      )
      const edges = await page
        .locator('.diagnostics summary span')
        .evaluateAll((nodes) =>
          nodes.map((n) => n.getBoundingClientRect().right),
        )
      assert.equal(new Set(edges).size, 1)
      await audit(page)
      await page.setViewportSize({ width: 320, height: 850 })
      await page.waitForFunction(() => document.body.scrollWidth <= innerWidth)
      assert.equal(
        await left('.diagnostics summary b'),
        await left('.check-body'),
      )
      assert.ok(
        await page
          .locator('nav a:visible')
          .evaluateAll((nodes) =>
            nodes.every((n) => n.getBoundingClientRect().right <= innerWidth),
          ),
      )
      await page.locator('.section-trigger').press('Enter')
      await page
        .locator('.section-menu')
        .getByRole('button', { name: 'Software bill of materials' })
        .press('Enter')
      const arrival = await page.evaluate(focusLayout)
      assert.equal(arrival.text, 'Software bill of materials')
      assert.ok(arrival.target.top >= arrival.header.bottom)
      await audit(page)
    })
  })

  test.describe('timeExplorer', () => {
    // Carry the selected date and directory across views.
    // Match the final revision IDs against the original slice.
    test('should follow a date and a directory through the time explorer, table and commit log', async ({
      page,
    }) => {
      await openReport(page)
      await page.locator('#trendsLink').click()
      await page.locator('.quality-plot canvas').first().waitFor()
      /**
       * Locate an exact accessible control name.
       * @param name - Button label.
       * @returns Playwright locator.
       */
      const button = (name: string) =>
        page.getByRole('button', { name, exact: true })
      const move = page.getByRole('slider', { name: 'Move through history' })
      const period = page.getByRole('combobox', { name: 'Selected period' })
      const scale = page.getByRole('combobox', { name: 'Time scale' })
      await page.locator('.section-trigger').press('Enter')
      await page
        .locator('.section-menu button')
        .filter({ hasText: 'Changes ·' })
        .press('Enter')
      const pinned = await page.evaluate(focusLayout)
      assert.ok(pinned.controls.top >= pinned.header.bottom)
      assert.ok(pinned.controls.top < pinned.header.bottom + 2)
      assert.ok(pinned.target.top >= pinned.controls.bottom)
      await move.press('ArrowLeft')
      assert.match(
        await page.locator('.time-context h2').innerText(),
        /2025-11/,
      )
      await scale.selectOption({ label: 'Year' })
      await move.press('Home')
      assert.equal(await period.inputValue(), '2024')
      await move.press('End')
      await button('Explore months').click()
      assert.equal(await period.inputValue(), '2025-12')
      await button('Play').click()
      await button('Pause').click()
      assert.equal(await period.inputValue(), '2025-01')
      await move.press('End')
      await button('File map').click()
      const canvas = page.locator('.file-plot canvas').first()
      await canvas.waitFor()
      /**
       * Sample rendered color from the file map.
       * @returns Canvas pixel data.
       * @throws When the canvas is unavailable.
       */
      const pixel = async () =>
        canvas.evaluate((n) => {
          if (!(n instanceof HTMLCanvasElement)) throw Error('Missing file map')
          const context = n.getContext('2d')
          if (!context) throw Error('Missing canvas context')
          return Array.from(context.getImageData(40, 90, 1, 1).data)
        })
      const december = await pixel()
      await move.press('ArrowLeft')
      await page.waitForFunction(() =>
        document
          .querySelector('.time-context h2')
          ?.textContent.includes('2025-11'),
      )
      assert.notDeepEqual(await pixel(), december)
      await canvas.click({ position: { x: 40, y: 90 } })
      assert.equal(await page.locator('.file-tools b').innerText(), 'test/')
      await move.press('End')
      assert.match(await page.locator('.file-tools').innerText(), /No changes/)
      await button('Up a folder').click()
      await page.locator('.file-map summary').press('Enter')
      const paths = page.locator('.file-list button')
      await paths.filter({ hasText: 'catalog/' }).press('Enter')
      await paths.first().press('Enter')
      assert.equal(await paths.count(), 24)
      await button('Next paths').click()
      assert.match(
        await page.locator('.file-tools').innerText(),
        /25–48 of 500/,
      )
      await audit(page)
      await paths.first().press('Enter')
      await page.locator('#changes').waitFor()
      assert.equal(await page.locator('#log details').count(), 1)
      await page.goBack()
      await button('Trend').click()
      await button('Explore days').click()
      assert.match(await period.inputValue(), /^2025-12-\d\d$/)
      await page.locator('.report-scope').click()
      await page.selectOption('#author', 'sam@example.org')
      await page
        .getByRole('combobox', { name: 'Measure', exact: true })
        .selectOption({ label: 'DIFF defect signals' })
      await button('Data table').click()
      assert.equal(await page.locator('#trends tbody tr').count(), 21)
      await page.setViewportSize({ width: 320, height: 850 })
      await page.waitForFunction(() => document.body.scrollWidth <= innerWidth)
      await audit(page)
      await button('File map').click()
      await page.waitForFunction(() => document.body.scrollWidth <= innerWidth)
      await audit(page)
    })
  })

  test.describe('fileMap', () => {
    // Use keyboard input through the accessible grid over the canvas.
    // Confirm the log follows the highlighted group.
    test('should navigate the canvas, compare groups and open the change log with the keyboard', async ({
      page,
    }) => {
      await openReport(page)
      await page.locator('.explorer canvas.painted').waitFor()
      const first = page.locator('.map-stage tbody th button').first()
      await first.press('ArrowRight')
      await page.keyboard.press('Enter')
      const cell = page.locator('.map-stage td button[aria-pressed="true"]')
      assert.equal(await cell.count(), 1)
      await page.getByRole('button', { name: 'Pin to compare' }).press('Enter')
      await first.press('Enter')
      assert.match(await page.locator('.inspector').innerText(), /Change from/)
      await page.getByRole('button', { name: 'Break down' }).press('Enter')
      assert.equal(
        await page.locator('.map-controls select').first().inputValue(),
        'File',
      )
      await page.getByRole('button', { name: 'Open commits' }).press('Enter')
      await page.locator('#changes').waitFor()
      assert.ok((await page.locator('#log details').count()) > 0)
      await audit(page)
      await page.goBack()
      await page
        .getByRole('button', { name: 'Back to all groups' })
        .press('Enter')
      assert.equal(
        await page.locator('.map-controls select').first().inputValue(),
        'Folder',
      )
      await page.emulateMedia({ forcedColors: 'active' })
      await first.press('ArrowRight')
      assert.ok(await page.locator('.map-stage td button:focus').isVisible())
    })
  })

  test.describe('showPortfolio', () => {
    // Create two local owners and a bare repository.
    // Follow the project link and verify the requested role on arrival.
    test('should scan two local organizations, including a bare repository, and open the chosen role', async ({
      page,
    }, testInfo) => {
      const base = testInfo.outputPath('.')
      /**
       * Create local history for portfolio assertions.
       * @param args - Git arguments.
       * @returns Command output.
       * @throws On Git failure.
       */
      const git = (...args: string[]) =>
        execFileSync('git', args, { cwd: base, stdio: 'pipe' })
      const repositories = [
        { name: 'alpha/service', path: 'alpha' },
        { name: 'beta/service', path: 'beta.git' },
      ]
      seedRepository(base, 'alpha')
      seedRepository(base, 'beta')
      git('clone', '--bare', '--single-branch', '--', 'beta', 'beta.git')
      const manifest = join(base, 'manifest.json')
      writeFileSync(manifest, JSON.stringify({ repositories }))
      const args = [
        resolve('apps/cli/dist/index.js'),
        '--out',
        base,
        'portfolio',
        manifest,
        '--provider',
        'offline',
      ]
      execFileSync(process.execPath, args, { stdio: 'pipe' })
      await openReport(page, join(base, 'portfolio', 'index.html'))
      /**
       * Read and validate the saved portfolio fixture.
       * @returns Parsed portfolio.
       * @throws For missing or invalid output.
       */
      const portfolio = () =>
        portfolioSchema.parse(
          JSON.parse(
            readFileSync(join(base, 'portfolio', 'portfolio.json'), 'utf8'),
          ),
        )
      const initial = portfolio()
      expect(initial.repositories).toHaveLength(2)
      /**
       * Compare portfolio cards against the expected repository selection.
       * @param members - Expected members.
       * @returns Promise resolving after the assertions.
       * @throws When totals disagree.
       */
      const validateTotals = async (members: typeof initial.repositories) => {
        await expect(page.locator('.portfolio-totals dt')).toHaveText([
          'Owners',
          'Repositories',
          'Commits',
          'Flagged commits',
        ])
        await expect(page.locator('.portfolio-totals dd')).toHaveText(
          [
            new Set(members.map((m) => m.owner)).size,
            members.length,
            members.reduce((n, m) => n + m.commits, 0),
            members.reduce((n, m) => n + m.flagged, 0),
          ].map(String),
        )
      }
      await validateTotals(initial.repositories)
      for (const member of initial.repositories)
        await verifyMember(page, base, member)
      await page.locator('.portfolio-list a').first().waitFor()
      assert.equal(await page.locator('.portfolio-list h2 a').count(), 2)
      await audit(page)
      await page
        .locator('.portfolio-filters select')
        .first()
        .selectOption('beta')
      await validateTotals(
        initial.repositories.filter((m) => m.owner === 'beta'),
      )
      assert.equal(await page.locator('.portfolio-list h2 a').count(), 1)
      await page.selectOption('#persona', '#reports/2')
      await page
        .getByRole('link', { name: 'beta/service', exact: true })
        .click()
      await page.locator('#reports').waitFor()
      assert.match(await page.locator('#repo').innerText(), /beta\/service/)
      assert.equal(await page.locator('#persona').inputValue(), '#reports/2')
      await page.getByRole('link', { name: /Portfolio/ }).click()
      await page.locator('.portfolio-list').waitFor()
      assert.equal(await page.locator('#persona').inputValue(), '#reports/2')
      renameSync(join(base, 'alpha'), join(base, 'moved-alpha'))
      const partial = spawnSync(process.execPath, args, { encoding: 'utf8' })
      assert.equal(partial.status, 1)
      const next = portfolio()
      const alpha = initial.repositories.find((r) => r.owner === 'alpha')
      const beta = initial.repositories.find((r) => r.owner === 'beta')
      assert.ok(alpha)
      assert.ok(beta)
      expect(next.failures).toMatchObject([
        {
          owner: 'alpha',
          stage: 'analysis',
          previous: { key: alpha.key, head: alpha.head },
        },
      ])
      expect(next.repositories).toMatchObject([
        {
          owner: 'beta',
          healthChange: { previousHead: beta.head, changes: [] },
        },
      ])
      await page.reload()
      await validateTotals(
        initial.repositories.filter((m) => m.owner === 'beta'),
      )
      assert.match(
        await page.locator('.scan-coverage').innerText(),
        /1 current · 1 stale/,
      )
      assert.equal(await page.locator('.portfolio-list h2 a').count(), 1)
      await page.locator('.scan-coverage summary').click()
      await expect(page.locator('.scan-coverage a')).toHaveAttribute(
        'href',
        'repositories/' + alpha.key + '/index.html#health',
      )
      await page.locator('.scan-coverage a').click()
      await page.locator('#health').waitFor()
      assert.match(await page.locator('#repo').innerText(), /alpha\/service/)
    })
  })

  test.describe('contributionPanel', () => {
    // Choose a contributor measure and follow its evidence.
    // The destination should identify the correction, even on a later page.
    test('should tie contributor evidence to the selected metric and open the exact correction', async ({
      page,
    }) => {
      await openReport(page)
      const panel = page.locator('#contributions')
      const select = panel.getByLabel('Compare by')
      const first = panel.locator('details').first()
      await expect(panel.locator('summary')).toHaveCount(4)
      await expect(first.locator('summary')).toContainText('#1 · Sam Lee')
      await expect(first.locator('.chosen b')).toHaveText('3 / 19')
      await select.selectOption('losses')
      await expect(panel.locator('.chosen b').first()).toBeVisible()
      await expect(panel.locator('.contribution-gap').first()).toContainText(
        'Review evidence',
      )
      await select.selectOption('followups')
      await expect(first.locator('.chosen b')).toHaveText('6 / 18')
      await first.locator('summary').press('Enter')
      await expect(first.locator('.contribution-example')).toHaveCount(0)
      await first.getByLabel('Show').selectOption({ index: 1 })
      await expect(first.locator('.contribution-example')).toHaveCount(6)
      await page.setViewportSize({ width: 360, height: 800 })
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(360)
      const row = first.locator('.contribution-example').first()
      const match = /Linked fix · ([a-f0-9]+)/.exec(await row.innerText())
      assert.ok(match?.[1])
      await row.getByText('Open correction').click()
      await expect(page.locator('#log details')).toHaveCount(1)
      await expect(page.locator('#log details')).toContainText(
        match[1].slice(0, 7),
      )
    })
  })
})
