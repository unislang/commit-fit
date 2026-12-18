// @vitest-environment jsdom
/** @file Test role panels and experiment summaries. */

import { test, expect, vi } from 'vitest'
import { brief, projects } from './brief.js'
import type { Report } from '@commit-fit/domain'
import { analyze } from '@commit-fit/analysis'
test('reports support print, paging, review evidence, experiments and inventory', () => {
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
  const print = vi.spyOn(window, 'print').mockImplementation(() => undefined)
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
    if (!b) throw Error(label)
    b.click()
  }
  click('AI engineering')
  expect(root.textContent).toContain('--evidence')
  expect(root.textContent).toContain('--replay-report')
  click('Print / PDF')
  expect(print).toHaveBeenCalled()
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
  draw(
    Array.from({ length: 8 }, (_, i) =>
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
    ),
  )
  click('PR1')
  expect(select).toHaveBeenCalled()
  expect(root.textContent).toContain('median saved')
  click('Development')
  expect(root.textContent).toContain('Shotgun Surgery')
  click('Show more')
  expect(root.querySelectorAll('.impact .rank button')).toHaveLength(8)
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
      projects: [p, { ...p, root: 'src', libraries: ['x'], unparsed: ['y'] }],
    },
    apply,
  )
  const input = root.querySelectorAll('input')[1]
  if (!input) throw Error()
  input.value = 'src'
  input.dispatchEvent(new Event('input'))
  click('Explore changes (1)')
  expect(apply).toHaveBeenCalledWith('src')
  expect(root.textContent).toContain('Declarations')
})
