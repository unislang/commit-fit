// @vitest-environment jsdom
/** @file Test repository and portfolio initialization and linked filters. */

import {
  afterAll,
  describe,
  beforeEach,
  afterEach,
  it,
  vi,
  expect,
} from 'vitest'
import { encodeSnapshot } from '../history.js'
import { readFileSync } from 'node:fs'
import { analyze, compile, measureComplexity } from '@commit-fit/analysis'
import { ok as assertFixture } from 'node:assert/strict'

describe('main.ts', () => {
  const chart = {
    resize: vi.fn(),
    clicks: new Map<
      string,
      (p: { componentType: string; name: string }) => void
    >(),
    labels: [] as string[],
  }

  vi.doMock('echarts/core', () => ({
    use: vi.fn(),
    /**
     * Bind a fake chart to an element.
     * @param el - Chart container.
     * @returns Test chart adapter.
     */
    init: (el: HTMLElement) => ({
      /**
       * Capture a chart selection handler.
       * @param _event - Event name.
       * @param fn - Selection listener.
       */
      on: (
        _event: string,
        fn: (p: { componentType: string; name: string }) => void,
      ) => {
        chart.clicks.set(_event === 'datazoom' ? el.id + '-zoom' : el.id, fn)
      },
      getOption: vi
        .fn()
        .mockReturnValue({ dataZoom: [{ startValue: 0, endValue: 1 }] }),
      resize: chart.resize,
      /**
       * Exercise label formatters for the supplied chart.
       * @param options - Chart configuration.
       */
      setOption: (options: {
        xAxis?: { axisLabel?: { formatter?: (id: string) => string } }
        series: {
          label?: { formatter: (p: { dataIndex: number }) => string }
        }[]
      }) => {
        const format = options.xAxis?.axisLabel?.formatter
        if (format) expect(format('01234567')).toBe('0123456')
        for (const series of options.series)
          if (series.label) {
            chart.labels.push(series.label.formatter({ dataIndex: 2 }))
            expect(series.label.formatter({ dataIndex: -1 })).toBe('')
          }
      },
    }),
  }))

  afterAll(() => {
    vi.doUnmock('echarts/core')
    vi.resetModules()
  })

  /**
   * Require a fixture dashboard element.
   * @param selector - CSS selector.
   * @returns Matching HTML element.
   * @throws If the element is missing.
   */
  function node(selector: string) {
    const n = document.querySelector(selector)
    if (!(n instanceof HTMLElement)) throw Error(selector)
    return n
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('initialize', () => {
    it('should synchronize charts, search, pagination and expanded ranges', async () => {
      const commits = Array.from({ length: 54 }, (_, i) =>
        analyze({
          id: String(i).padStart(8, '0'),
          date: String(2020 + i) + '-01-01',
          parents: i ? [String(i - 1).padStart(8, '0')] : [],
          name: i < 50 ? 'Lee' : 'Sam',
          email: i < 50 ? 'l' : 's',
          subject: i % 2 ? 'fix: protect input' : 'update',
          message:
            i > 0 && i < 16 ? 'Fixes: ' + String(i - 1).padStart(8, '0') : '',
          files: [
            {
              path: i % 3 ? 'api/input.ts' : 'ui/form.ts',
              binary: false,
              added: 2,
              deleted: 1,
            },
            { path: 'icon.bin', binary: true, added: 0, deleted: 0 },
          ],
          diff:
            i === 52
              ? ''
              : 'diff --git a/input b/input\n@@ -1 +1,2 @@\n-old\n+eval(x)\n+line\n@@ -5,0 +6 @@\n+added',
        }),
      )
      for (const [index, c] of commits.slice(-3).entries())
        commits[commits.length - 3 + index] = measureComplexity(
          c,
          (paths) =>
            new Map(
              paths.map((path) => [
                path,
                {
                  before: 'function old(){}',
                  after: c.id.endsWith('52')
                    ? ''
                    : 'function newer(){if(x)return 1}',
                },
              ]),
            ),
        )
      commits[9]?.files.pop()
      const root = commits[0]
      assertFixture(root)
      root.baseline = { findings: [] }
      const last = commits.at(-1)
      assertFixture(last)
      last.trailers = ['Refs: TASK-1']
      last.reviewed = 'partial'
      const report = {
        portfolioMember: true,
        health: [
          {
            id: 'check',
            title: 'Check',
            severity: 'medium',
            action: 'Review',
            status: 'review',
            conditions: { all: [{ fact: 'one', operator: 'equal', value: 1 }] },
            observations: {
              one: { value: 1, examples: [{ commit: 'abc', label: 'sample' }] },
            },
          },
        ],
        projects: [
          {
            root: '.',
            ecosystems: [],
            managers: [],
            manifests: [],
            tools: [],
            libraries: [],
            unparsed: [],
          },
        ],
        repo: 'Example',
        evidence: [
          {
            commit: '00000053',
            kind: 'deployment',
            date: '2026-01-01T00:00:00Z',
            source: 'CI',
            status: 'ok',
            label: 'Release sample',
          },
        ],
        provider: 'offline',
        head: 'abc',
        generated: '2073-01-02',
        ...compile(commits),
      }
      const markup = readFileSync(
        'packages/dashboard/src/browser/index.html',
        'utf8',
      )
      document.documentElement.innerHTML = markup
        .replace('__APP_CSS__', '')
        .replace('__REPORT_JSON__', () => JSON.stringify(report))
      vi.stubGlobal(
        'ResizeObserver',
        class {
          /** Capture the dashboard resize listener for a simulated viewport change.
           * @param callback - Callback invoked when the fixture changes size.
           */
          constructor(callback: () => void) {
            callback()
          }
          /**
           * Stand in for layout observation.
           * @returns No observation handle.
           */
          observe() {
            return undefined
          }
        },
      )
      HTMLElement.prototype.scrollIntoView = vi.fn()
      await import('./main.js')
      expect(chart.resize).toHaveBeenCalledTimes(5)
      expect(chart.resize).toHaveBeenCalledWith()
      chart.clicks.get('diff-zoom')?.({ componentType: 'datazoom', name: '' })
      expect(node('#diff-summary dd').textContent).toBe('2')
      expect(chart.labels).toContain('53 · 98%')
      expect(
        document.querySelectorAll(
          '#log details, #projects article, #health article, #trends article',
        ),
      ).toHaveLength(0)
      await navigate(() => {
        node('#grade .grade-actions button').click()
      })
      expect(node('#navCount').textContent).toBe('1')
      node('#reset').click()
      await navigate(() => {
        location.hash = '#overview'
      })
      node('.skip').click()
      node('#metrics article:nth-child(2) button').click()
      expect(document.activeElement?.id).toBe('historyCard')
      node('#metrics article:nth-child(3) button').click()
      expect(document.activeElement?.id).toBe('hotspots')
      const dimension = node('#dimension')
      assertFixture(dimension instanceof HTMLSelectElement)
      expect(dimension.value).toBe('File')
      dimension.value = 'Folder'
      node('#dimension').dispatchEvent(new Event('input'))
      node('#files-toggle').click()
      node('#files-data button').click()
      node('#reset').click()
      node('#files-toggle').click()
      await navigate(() => {
        location.hash = '#changes'
      })
      expect(document.querySelectorAll('#log details')).toHaveLength(50)
      node('#more').click()
      expect(document.querySelectorAll('#log details')).toHaveLength(54)
      const details = node('#log details')
      details.dispatchEvent(new Event('toggle'))
      details.setAttribute('open', '')
      details.dispatchEvent(new Event('toggle'))
      expect(details.textContent).toContain('Old 1 → New 1–2')
      expect(details.textContent).toContain('Old — → New 6')
      expect(details.textContent).toContain('binary')
      expect(details.textContent).toContain('newer  0 → 2 (+2)')
      expect(details.textContent).toContain('Release sample')
      expect(details.textContent).toContain('Partial model review')
      expect(details.textContent).toContain('Refs: TASK-1')
      /**
       * Perform an action and wait for a route change.
       * @param action - Navigation trigger.
       * @returns Promise resolving after hash navigation.
       */
      function navigate(action: () => void) {
        return new Promise<void>((resolve) => {
          window.addEventListener(
            'hashchange',
            () => {
              resolve()
            },
            { once: true },
          )
          action()
        })
      }
      await navigate(() => {
        location.hash = '#overview'
      })
      expect(node('#log').childElementCount).toBe(0)
      await navigate(() => {
        location.hash = '#changes/flagged'
      })
      expect(node('#chips').textContent).toContain('With alerts')
      await navigate(() => {
        location.hash = '#overview'
      })
      expect(node('#chips').textContent).not.toContain('With alerts')
      await navigate(() => {
        location.hash = '#changes/flagged'
      })
      await navigate(() => {
        node('#chips button').click()
      })
      await navigate(() => {
        location.hash = '#overview'
      })
      node('#author').dispatchEvent(new Event('input'))
      node('#jump button').click()
      expect(document.activeElement?.id).toBe('exploreHome')
      node('#advanced').click()
      const tag = node('#type')
      assertFixture(tag instanceof HTMLSelectElement)
      tag.selectedIndex = 1
      tag.dispatchEvent(new Event('input'))
      node('#chips button').click()
      expect(tag.selectedIndex).toBe(0)
      chart.clicks.get('diff')?.({ componentType: 'axis', name: '' })
      await navigate(() => {
        chart.clicks.get('diff')?.({
          componentType: 'series',
          name: '00000053',
        })
      })
      expect(node('#log details').hasAttribute('open')).toBe(true)
      node('#chips button').click()
      await navigate(() => {
        location.hash = '#trends'
      })
      expect(node('#trends').hidden).toBe(false)
      await navigate(() => {
        location.hash = '#health'
      })
      await navigate(() => {
        node('#health .link').click()
      })
      await navigate(() => {
        location.hash = '#projects'
      })
      expect(node('#history').hidden).toBe(true)
      node('#projects article button').removeAttribute('disabled')
      await navigate(() => {
        node('#projects article button').click()
      })
      node('#reset').click()
      await navigate(() => {
        location.hash = '#reports'
      })
      expect(node('#history').hidden).toBe(true)
      node('.report-scope').click()
      expect(node('#history').hidden).toBe(false)
      node('.report-scope').click()
      expect(node('.report-scope').getAttribute('aria-expanded')).toBe('false')
      const picker = node('#persona')
      assertFixture(picker instanceof HTMLSelectElement)
      picker.selectedIndex = 2
      await navigate(() => {
        picker.dispatchEvent(new Event('change'))
      })
      expect(location.hash).toBe('#reports/2')
      picker.selectedIndex = 0
      await navigate(() => {
        picker.dispatchEvent(new Event('change'))
      })
      await navigate(() => {
        location.hash = '#reports'
      })
      await navigate(() => {
        node('.priority .rank button').click()
      })
      expect(node('#navCount').textContent).toBe('1')
      await navigate(() => {
        location.hash = '#overview'
      })
      chart.clicks.get('complexity')?.({
        componentType: 'series',
        name: '00000053',
      })
      expect(node('#metrics strong').textContent).toBe('1')
      node('#reset').click()
      chart.clicks.get('files')?.({ componentType: 'axis', name: 'ignored' })
      chart.clicks.get('files')?.({ componentType: 'series', name: '2–3' })
      expect(node('#chips').textContent).toContain('Files')
      node('#chips button').click()
      node('#areas button').click()
      expect(node('#chips').textContent).toContain('Folder')
      node('#reset').click()
      /**
       * Open the first profile and dispatch the toggle event.
       */
      function expandProfile() {
        const item = node('#people details')
        item.setAttribute('open', '')
        item.dispatchEvent(new Event('toggle'))
      }
      expandProfile()
      node('#people button').click()
      expect(node('#chips').textContent).toContain('Author')
      const navigation = new Promise<void>((resolve) => {
        window.addEventListener(
          'hashchange',
          () => {
            resolve()
          },
          { once: true },
        )
      })
      expandProfile()
      node('#people .evidence-open').click()
      node('#people td button').click()
      await navigation
      expect(node('#overview').hidden).toBe(true)
      expect(node('#changes').hidden).toBe(false)
      expect(node('#navCount').textContent).toBe('1')
      node('#reset').click()
      const other = document.querySelectorAll('#log details')[4]
      other?.setAttribute('open', '')
      other?.dispatchEvent(new Event('toggle'))
      for (const select of document.querySelectorAll('#filters select')) {
        node('#reset').click()
        assertFixture(select instanceof HTMLSelectElement)
        for (const index of [1, 2]) {
          select.selectedIndex = index
          select.dispatchEvent(new Event('input'))
        }
      }
      const search = node('#filters input')
      assertFixture(search instanceof HTMLInputElement, 'Expected search')
      search.value = 'nothing matching'
      search.dispatchEvent(new Event('input'))
      expect(node('#log').textContent).toContain('No changes')
      expect(node('#selection-empty').hidden).toBe(false)
      node('#selection-empty button').click()
      expect(node('#selection-empty').hidden).toBe(true)
      expect(search.value).toBe('')
      vi.unstubAllGlobals()
    })
    it('should open a segmented snapshot and cancel stale large-history searches on reset', async (t) => {
      vi.resetModules()
      t.onTestFinished(() => {
        vi.unstubAllGlobals()
      })
      vi.stubGlobal(
        'ResizeObserver',
        class {
          /** Ignore chart layout in this DOM fixture. */
          observe() {}
        },
      )
      window.history.replaceState(null, '', '#changes')
      const base = analyze({
        id: 'a',
        name: 'A',
        email: 'a',
        parents: [],
        date: '2025-01-01',
        subject: 'sample',
        message: '',
        diff: '',
        files: [],
      })
      delete base.tags
      const commits = Array.from({ length: 501 }, (_, i) => ({
        ...base,
        id: 'id-' + String(i),
      }))
      const data = encodeSnapshot({
        repo: 'sample',
        head: 'id-500',
        provider: 'offline',
        generated: 'now',
        profiles: [],
        commits,
      })
      document.documentElement.innerHTML = readFileSync(
        'packages/dashboard/src/browser/index.html',
        'utf8',
      )
        .replace('__APP_CSS__', '')
        .replace('__REPORT_JSON__', () => data)
      await import('./main.js')
      await vi.waitFor(() => {
        expect(node('#navCount').textContent).toBe('501')
      })
      const search = node('#filters input')
      assertFixture(search instanceof HTMLInputElement)
      search.value = 'id-410'
      search.dispatchEvent(new Event('input'))
      expect(node('#navCount').textContent).toBe('501')
      await vi.waitFor(() => {
        expect(node('#navCount').textContent).toBe('1')
      })
      expect(node('#log summary').textContent).toContain('id-410')
      search.value = 'unused'
      search.dispatchEvent(new Event('input'))
      node('#reset').click()
      expect(node('#navCount').textContent).toBe('501')
      expect(document.querySelectorAll('#log > details')).toHaveLength(50)
      window.history.replaceState(null, '', '#overview')
    })
  })
})
