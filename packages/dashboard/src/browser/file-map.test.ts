// @vitest-environment jsdom
/** @file Test file treemap navigation and paging. */

import { expect, test, vi } from 'vitest'
import { analyze } from '@commit-fit/analysis'
import { fileMap } from './file-map.js'

const chart = vi.hoisted(() => ({
  resize: vi.fn(),
  clear: vi.fn(),
  setOption: vi.fn<
    (option: {
      series: {
        data: {
          label: { formatter: () => string }
          tooltip: { formatter: () => string }
        }[]
      }[]
    }) => void
  >(),
  on: vi.fn<(event: string, select: (p: { name: string }) => void) => void>(),
}))
vi.mock('echarts/core', () => ({
  /**
   * Create a test chart for file navigation.
   * @returns Controllable chart adapter.
   */
  init: () => chart,
  use: vi.fn(),
}))

test('keeps a directory across dates and exposes all paths and counts across pages', (t) => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(cb: () => void) {
        cb()
      }
      /**
       * Stand in for browser resize observation.
       * @returns No observation handle.
       */
      observe() {
        return undefined
      }
    },
  )
  t.onTestFinished(() => {
    vi.unstubAllGlobals()
  })
  const root = document.createElement('div')
  const open = vi.fn()
  const pause = vi.fn()
  const view = fileMap(root, open, pause)
  const commit = analyze({
    id: 'a',
    date: '2025-01-01',
    name: 'Sam',
    email: 's',
    parents: [],
    subject: 'test',
    message: '',
    diff: '',
    files: [
      { path: 'index.ts', added: 0, deleted: 1, binary: false },
      ...Array.from({ length: 2504 }, (_, i) => ({
        path: 'src/' + String(i) + '.ts',
        added: i % 2,
        deleted: 0,
        binary: false,
      })),
    ],
  })
  const rows = [commit, { ...commit, id: 'b' }]
  view.update(rows)
  view.update(rows)
  const click = chart.on.mock.calls[0]?.[1]
  click?.({ name: 'unknown' })
  click?.({ name: 'src/' })
  expect(root.querySelector('.file-tools b')?.textContent).toBe('src/')
  expect(
    chart.setOption.mock.calls
      .at(-1)?.[0]
      .series[0]?.data[0]?.label.formatter(),
  ).toContain('+2')
  expect(
    chart.setOption.mock.calls
      .at(-1)?.[0]
      .series[0]?.data[0]?.tooltip.formatter(),
  ).toContain('Commits · 2')
  expect(root.querySelectorAll('.file-list button')).toHaveLength(24)
  /**
   * Click a file map control if present.
   * @param selector - CSS selector.
   * @returns Completion of the simulated click.
   */
  const press = (selector: string) =>
    root.querySelector<HTMLButtonElement>(selector)?.click()
  press('[aria-label="Next paths"]')
  expect(root.textContent).toContain('25–48 of 2,504')
  press('[aria-label="Previous paths"]')
  press('.file-list button')
  expect(open).toHaveBeenCalledWith(expect.stringMatching(/^src\//), ['a', 'b'])
  view.update([])
  expect(root.textContent).toContain('No changes')
  press('.file-tools button')
  expect(root.textContent).toContain('Repository root')
  root.querySelector('details')?.dispatchEvent(new Event('toggle'))
  expect(pause).toHaveBeenCalled()
})
