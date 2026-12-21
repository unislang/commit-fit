// @vitest-environment jsdom
/** @file Test role panels and experiment summaries. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { brief, projects } from './brief.js'
import { defaults, type Report } from '@commit-fit/domain'
import { analyze } from '@commit-fit/analysis'
import { ok as assertFixture } from 'node:assert/strict'

describe('brief.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('brief', () => {
    it('should report support print, paging, review evidence, experiments and inventory', () => {
      const root = document.createElement('div')
      const report: Report = {
        repo: 'ex',
        generated: 'now',
        head: 'abc',
        provider: 'offline',
        commits: [],
        profiles: [],
      }
      const apply = vi.fn()
      projects(root, report, apply)
      expect(root.textContent).toContain('No project')
      const print = vi
        .spyOn(window, 'print')
        .mockImplementation(() => undefined)
      const select = vi.fn()
      const draw = brief(root, report, select)
      draw([])
      /**
       * Activate a named panel control.
       * @param label - Visible button label.
       * @throws If the control is missing.
       */
      function click(label: string) {
        const b = [...root.querySelectorAll('button')].find((b) =>
          b.textContent.includes(label),
        )
        assertFixture(b, label)
        b.click()
      }
      draw([], 6)
      draw([], 5)
      expect(root.textContent).toContain('--evidence')
      expect(root.textContent).toContain('--replay-report')
      click('Print / PDF')
      expect(print).toHaveBeenCalledExactlyOnceWith()
      const stats = {
        modelCalls: 2,
        toolCalls: 1,
        elapsedMs: 2,
        tools: {},
        referenceMatch: 1,
        failures: [],
      }
      report.experiments = [
        {
          pr: 'PR1',
          provider: 'x',
          model: 'y',
          generated: 'now',
          head: 'abc',
          base: 'a',
          baselineHash: 'aa',
          candidateHash: 'bb',
          results: [
            {
              id: 'job',
              commits: ['1'],
              oracle: 'docker',
              trials: [
                {
                  ...stats,
                  variant: 'baseline',
                  acceptance: 1,
                  complexity: null,
                  tokens: 6,
                },
                {
                  ...stats,
                  variant: 'candidate',
                  acceptance: 1,
                  complexity: null,
                  tokens: 3,
                },
                {
                  ...stats,
                  variant: 'baseline',
                  acceptance: 0,
                  complexity: null,
                  tokens: null,
                },
                {
                  ...stats,
                  variant: 'candidate',
                  acceptance: 1,
                  complexity: 1,
                  tokens: 3,
                },
              ],
              summary: [
                {
                  metric: 'ms',
                  medianSaved: 3,
                  medianPercent: 25,
                  pairs: 1,
                  wins: 1,
                  losses: 0,
                },
                {
                  metric: 'tokens',
                  medianSaved: null,
                  medianPercent: null,
                  pairs: 0,
                  wins: 0,
                  losses: 0,
                },
              ],
            },
          ],
        },
      ]
      const changes = Array.from({ length: 8 }, (_, i) =>
        analyze({
          id: String(i),
          parents: [],
          date: '',
          name: '',
          email: '',
          subject: '',
          message: '',
          diff: '',
          files: Array.from({ length: 5 }, (_, j) => ({
            path: String((i + j) % 8),
            binary: false,
            added: 1,
            deleted: 0,
          })),
        }),
      )
      const paths = ['team, one', 'team, two'].map(
        (name) => 'apps/' + name + '/' + 'nested/'.repeat(67) + 'index.ts',
      )
      const example = analyze({
        id: 'example',
        parents: ['p'],
        name: '',
        email: '',
        subject: '',
        date: '',
        message: '',
        diff: '',
        files: paths.map((path) => ({
          path,
          binary: false,
          added: 1,
          deleted: 0,
        })),
      })
      for (const f of example.files)
        f.complexity = {
          before: 1,
          after: 12,
          delta: 11,
          functions: [{ name: 'main', before: 1, after: 12, delta: 11 }],
        }
      draw([example], 0)
      expect(root.querySelector('.matrix .rank')?.textContent).not.toContain(
        'nested/',
      )
      expect(
        Array.from(
          root.querySelectorAll('.matrix-paths code'),
          (e) => e.textContent,
        ).sort(),
      ).toEqual(paths)
      draw(changes, 5)
      expect(root.querySelector('.outcomes')).toBeTruthy()
      expect(root.textContent).toContain('Reported Docker acceptance')
      click('Inspect task changes')
      expect(select).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ ids: ['1'], label: 'PR1 / job' }),
      )
      click('PR1')
      expect(select).toHaveBeenCalledTimes(2)
      expect(select).toHaveBeenLastCalledWith(
        expect.objectContaining({ label: 'PR1 / job', ids: ['1'], value: 4 }),
      )
      expect(root.textContent).toContain('No paired result')
      expect(root.textContent).toContain('3 median saved (50%)')
      draw(changes, 4)
      expect(root.textContent).toContain('Shotgun Surgery')
      const next = root.querySelectorAll('.impact .pager button')[1]
      assertFixture(next instanceof HTMLButtonElement, 'Missing next page')
      next.click()
      expect(root.querySelectorAll('.impact .rank button')).toHaveLength(3)
      const limited = brief(
        root,
        {
          ...report,
          commits: changes,
          reporting: { ...defaults.reporting, cochangePairBudget: 10 },
        },
        select,
      )
      limited(changes, 4)
      expect(root.textContent).toContain('7 older commits omitted')
      const p = {
        root: '.',
        ecosystems: [],
        managers: [],
        tools: [],
        libraries: [],
        unparsed: [],
        manifests: [],
      }
      projects(
        root,
        {
          ...report,
          commits: [
            analyze({
              id: 'a',
              name: 'a',
              email: '',
              subject: '',
              date: '',
              parents: [],
              message: '',
              diff: '',
              files: [],
            }),
          ].map((c) => ({
            ...c,
            files: ['src', 'src', ''].map((path) => ({
              area: 'a',
              added: 1,
              deleted: 0,
              binary: false,
              folder: '.',
              ranges: [],
              path,
              project: path,
            })),
          })),
          projects: [
            p,
            { ...p, root: 'src', libraries: ['x'], unparsed: ['y'] },
          ],
        },
        apply,
      )
      const input = root.querySelectorAll<HTMLInputElement>(
        'input[type="search"]',
      )[1]
      assertFixture(input)
      input.value = 'src'
      input.dispatchEvent(new Event('input'))
      expect(
        root.querySelector('.project-layout .plots:not(:empty)')?.textContent,
      ).toContain('src')
      expect(
        root.querySelector('.project-layout .plots:not(:empty)')?.textContent,
      ).not.toContain('Repository root')
      click('Explore changes (1)')
      expect(apply).toHaveBeenCalledExactlyOnceWith('src')
      expect(root.textContent).toContain('Declarations')
      vi.stubGlobal('matchMedia', () => ({ matches: true }))
      HTMLElement.prototype.scrollIntoView = vi.fn()
      root.querySelector<HTMLButtonElement>('.tree-project')?.click()
      expect(
        root
          .querySelector('.project-layout .plots[tabindex]')
          ?.getAttribute('tabindex'),
      ).toBe('-1')
      root
        .querySelector<HTMLButtonElement>('.tree-home[aria-pressed="false"]')
        ?.click()
      vi.unstubAllGlobals()
    })
  })

  describe('projects', () => {
    it('should search every project before resetting the page and retaining the right drill-down', () => {
      const root = document.createElement('div')
      const select = vi.fn()
      const inventory = Array.from({ length: 31 }, (_, i) => ({
        root: 'project-' + String(i),
        ecosystems: [],
        managers: [],
        tools: [],
        libraries: ['lib-' + String(i)],
        unparsed: [],
        manifests: [],
      }))
      projects(
        root,
        {
          repo: 'example',
          head: 'tip',
          provider: 'offline',
          generated: 'now',
          profiles: [],
          projects: inventory,
          commits: [],
        },
        select,
      )
      expect(root.querySelectorAll('article')).toHaveLength(12)
      const field = root.querySelector<HTMLInputElement>('input[type="search"]')
      assertFixture(field, 'Missing search')
      root.querySelectorAll<HTMLButtonElement>('.pager button')[1]?.click()
      expect(root.querySelector('h2')?.textContent).toBe('project-12')
      field.value = 'lib-30'
      field.dispatchEvent(new Event('input'))
      expect(root.querySelectorAll('article')).toHaveLength(1)
      expect(root.querySelector('h2')?.textContent).toBe('project-30')
      field.value = ''
      field.dispatchEvent(new Event('input'))
      expect(root.querySelector('h2')?.textContent).toBe('project-0')
      field.value = 'unmatched'
      field.dispatchEvent(new Event('input'))
      expect(root.textContent).toContain('No matching projects')
      root.querySelector<HTMLButtonElement>('.empty-state button')?.click()
      expect(field.value).toBe('')
      expect(root.querySelectorAll('article')).toHaveLength(12)
    })
  })
})
