/** @file Verify card, evidence, project and timeline navigation against the offline report. */

import { test, expect } from 'playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { writeFileSync } from 'node:fs'
import { dashboard } from '../index.js'
import type { Report } from '@commit-fit/domain'
import { ok as assertFixture } from 'node:assert/strict'

test.describe('main.ts', () => {
  const demo = pathToFileURL(resolve('examples/demo.html')).href

  test.describe('languagePicker', () => {
    // Exercise the standalone file in Spanish. Captions change while stable filters and the flagged log keep the same records.
    test('should preserve the active route and bind translated controls to the original metrics', async ({
      page,
    }) => {
      await page.goto(demo + '#overview')
      await page.locator('#reportLocale').selectOption('es')
      await expect(page.locator('html')).toHaveAttribute('lang', 'es')
      await expect(page.locator('#title')).toHaveText('Resumen del repositorio')
      await expect(page.locator('.grade-toggle')).toHaveText(
        'Detalles de calificación',
      )
      await page.setViewportSize({ width: 1280, height: 900 })
      const group = page.locator('[data-control=group]')
      await group.selectOption({ label: 'Autor' })
      await expect(group).toHaveValue('Author')
      await expect(page.locator('.map-stage table')).toHaveAttribute(
        'aria-label',
        /por Autor/,
      )
      const metric = page.locator('#contributions select')
      await metric.selectOption({ label: 'Documentación añadida' })
      await expect(metric).toHaveValue('docs')
      await expect(page.locator('.contribution-note')).toContainText(
        'Se excluyen los comentarios',
      )
      await page.getByRole('link', { name: /Commits marcados/ }).click()
      await expect(page.locator('#title')).toHaveText('Commits marcados')
      await expect(page.locator('#results')).toHaveText('57 de 84 commits')
      await expect(page.locator('#status')).toHaveValue('With alerts')
      await expect(page.locator('#log summary .warn')).toHaveCount(50)
      await page.locator('#reportLocale').selectOption('en')
      await expect(page.locator('#title')).toHaveText('Flagged commits')
      await expect(page.locator('#results')).toHaveText('57 of 84 commits')
    })
  })

  test.describe('changeLog', () => {
    // Use the count as the expected result set.
    // A drill-down that silently drops a filter can still land on the correct page.
    test('should drill directly into the counted flagged commits without widening the active filters', async ({
      page,
    }) => {
      await page.goto(demo)
      const metrics = page.locator('#metrics')
      await expect(metrics.locator('strong').last()).toHaveText('57')
      const flagged = metrics.getByRole('link', { name: /Flagged commits/ })
      await flagged.press('Enter')
      await expect(page.locator('#title')).toHaveText('Flagged commits')
      await expect(page.locator('#results')).toHaveText('57 of 84 commits')
      await expect(page.locator('#log summary .warn')).toHaveCount(50)
      await page.reload()
      await expect(page.locator('#status')).toHaveValue('With alerts')
      await page.locator('#chips button').click()
      await expect(page.locator('#results')).toHaveText('84 of 84 commits')
      await page.locator('#homeLink').click()
      await page.locator('#author').selectOption('sam@example.org')
      await page.locator('#advanced').click()
      await page.locator('#status').selectOption('High priority')
      const count = await metrics.locator('strong').last().innerText()
      expect(Number(count)).toBeGreaterThan(0)
      await flagged.click()
      await expect(page.locator('#results')).toHaveText(
        count + ' of 84 commits',
      )
      await page.goBack()
      await expect(page.locator('#author')).toHaveValue('sam@example.org')
      await expect(page.locator('#status')).toHaveValue('High priority')
      await page.locator('#reset').click()
      await metrics.getByRole('button', { name: /Unique files/ }).click()
      await expect(page.locator('#dimension')).toHaveValue('File')
      await expect(page.locator('#hotspots')).toBeFocused()
      await metrics.getByRole('button', { name: /Lines changed/ }).click()
      await expect(page.locator('#historyCard')).toBeFocused()
      await expect(page.locator('#diff-summary dd')).toHaveText([
        '55',
        '+14,530',
        '−6,726',
        '+7,804',
      ])
      await expect(page.locator('.added-trend')).toContainText(
        '2,882 more lines added',
      )
      const bounds = await page.locator('#diff').boundingBox()
      assertFixture(bounds, 'Missing timeline')
      const handle = bounds.x + 60 + ((bounds.width - 84) * 29) / 83
      const y = bounds.y + bounds.height - 13
      await page.mouse.move(handle, y)
      await page.mouse.down()
      await page.mouse.move(handle + 120, y, { steps: 8 })
      await page.mouse.up()
      await expect(page.locator('#diff-summary dd').first()).not.toHaveText(
        '55',
      )
      await expect(page.locator('.license-footer details')).toHaveCount(0)
      await expect(page.locator('.license-footer a[download]')).toHaveCount(2)
    })
  })

  test.describe('activityMap', () => {
    // Resize the same history before switching metrics.
    // A different viewport must never change the comparison baseline.
    test('should keep map classifications stable across widths and offer a volume view', async ({
      page,
    }) => {
      await page.goto(demo)
      const map = page.locator('#exploreHome')
      const scale = map.getByLabel('Color by')
      await expect(scale).toHaveValue('Normal range')
      const cell = map.locator('[data-mark="↑↑"]').last()
      await cell.click()
      await expect(map.locator('.inspector')).toContainText('At least double')
      const name = await cell.getAttribute('aria-label')
      await page.setViewportSize({ width: 390, height: 820 })
      await expect(map.locator('[data-mark="↑↑"]').last()).toHaveAttribute(
        'aria-label',
        String(name),
      )
      await map.getByRole('button', { name: /Map settings/ }).click()
      await scale.selectOption('Volume')
      await expect(map.locator('.map-legend')).toBeHidden()
      await expect(map.locator('.map-note')).toContainText('Darker cells')
    })
  })

  test.describe('projectTree', () => {
    // Give two projects similar, deeply nested paths.
    // The visible labels must remain distinct and the full paths accessible.
    test('should keep deep project paths distinct in the tree and matrix on a phone', async ({
      page,
    }, info) => {
      const path = info.outputPath('deep.html')
      const files = ['a', 'b'].map(
        (key) =>
          'packages/team, ' + key + '/' + 'folder/'.repeat(66) + 'index.ts',
      )
      const projects = [
        '.',
        'packages/app',
        'packages/app/client',
        'packages/api',
      ].map((root) => ({
        root,
        tools: [],
        ecosystems: [],
        managers: [],
        libraries: [],
        unparsed: [],
        manifests: ['package.json'],
      }))
      const report: Report = {
        projects,
        profiles: [],
        head: 'tip',
        generated: '2026-02-01',
        repo: 'sample',
        provider: 'offline',
        commits: [
          {
            id: 'tip',
            date: '2026-01-01',
            parents: ['p'],
            name: 'Sam',
            author: 'Sam',
            email: '',
            type: 'feat',
            scope: '',
            feature: '',
            subject: 'setup',
            title: 'setup',
            summary: '',
            added: 2,
            deleted: 0,
            links: [],
            findings: [],
            reviewed: 'rules',
            files: files.map((path) => ({
              path,
              project: 'packages/app/client',
              folder: 'packages',
              area: 'api',
              added: 1,
              deleted: 0,
              binary: false,
              ranges: [],
              complexity: {
                before: 1,
                after: 12,
                delta: 11,
                functions: [{ name: 'start', before: 1, after: 12, delta: 11 }],
              },
            })),
          },
        ],
      }
      writeFileSync(path, dashboard(report))
      await page.setViewportSize({ width: 320, height: 740 })
      await page.goto(pathToFileURL(path).href + '#projects')
      await page
        .getByRole('button', { name: 'Inspect project packages/app/client' })
        .click()
      await expect(page.locator('#projects article h2')).toHaveText(
        'packages/app/client',
      )
      await page.locator('.tree-home').click()
      await expect(page.locator('#projects article')).toHaveCount(4)
      const search = page.locator('#projects input[type=search]')
      await search.fill('missing')
      await page.getByRole('button', { name: 'Clear project search' }).click()
      await expect(search).toBeFocused()
      await page.locator('#reportsLink').click()
      const matrix = page.locator('#report-matrix')
      await expect(matrix.locator('.rank')).not.toContainText('folder/')
      await matrix.getByText('Explore example paths').click()
      for (const summary of await matrix
        .locator('.matrix-paths details summary')
        .all())
        await summary.click()
      await expect(matrix.locator('code')).toHaveText(files)
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(320)
      await matrix.locator('.rank button:enabled').click()
      await expect(page.locator('#log details')).toHaveCount(1)
    })
  })

  test.describe('showGrade', () => {
    // Compare an empty report with a filter that removes every row.
    // Only the second case can be recovered by clearing filters.
    test('should distinguish an unscanned history from zero matching commits', async ({
      page,
    }, info) => {
      const path = info.outputPath('empty.html')
      writeFileSync(
        path,
        dashboard({
          commits: [],
          profiles: [],
          repo: 'new',
          head: 'ref',
          provider: 'offline',
          generated: '2026-01-01',
        }),
      )
      await page.goto(pathToFileURL(path).href)
      await expect(page.locator('#empty-title')).toHaveText(
        'No commits in this report',
      )
      await expect(page.locator('#selection-empty button')).toBeHidden()
      await expect(page.locator('#metrics a, #metrics button')).toHaveCount(0)
      await expect(page.locator('#historyCard')).toBeHidden()
      await page.locator('#projectsLink').click()
      await expect(page.locator('#selection-empty')).toBeHidden()
      await expect(page.locator('#projects .empty-state')).toContainText(
        'No project inventory',
      )
    })
  })
})
