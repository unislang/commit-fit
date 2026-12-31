// @vitest-environment jsdom
/** @file Test large change navigation and line ranges. */

import {
  afterAll,
  describe,
  beforeEach,
  afterEach,
  it,
  vi,
  expect,
} from 'vitest'
import { analyze } from '@commit-fit/analysis'
import { ok as assertFixture } from 'node:assert/strict'

describe('change-files.ts', async () => {
  vi.doMock('./diagram.js', () => ({ showDiagram: vi.fn() }))

  const { changeFiles } = await import('./change-files.js')

  const { showDiagram } = await import('./diagram.js')

  afterAll(() => {
    vi.doUnmock('./diagram.js')
    vi.resetModules()
  })

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('changeFiles', () => {
    it('should bound rows for 5,001 files, 201 hunks, alerts and functions and find the final path', () => {
      const root = document.createElement('section')
      const c = analyze({
        name: 'Alex',
        subject: 'feat: big import',
        email: 'a',
        id: 'b',
        parents: [],
        message: '',
        date: 'now',
        diff: '',
        files: Array.from({ length: 5001 }, (_, i) => ({
          path: 'src-' + String(i % 10) + '/file-' + String(i) + '.ts',
          added: i,
          deleted: 1,
          binary: false,
        })),
      })
      const [first, second, last] = [c.files[0], c.files[1], c.files.at(-1)]
      assertFixture(first)
      assertFixture(second)
      assertFixture(last)
      first.ranges = Array.from({ length: 201 }, () => ({
        oldStart: 1,
        newStart: 4,
        added: 2,
        deleted: 0,
      }))
      first.complexity = {
        before: 10,
        after: 10,
        delta: 0,
        functions: Array.from({ length: 201 }, () => ({
          name: 'run',
          before: 3,
          after: 2,
          delta: -1,
        })),
      }
      second.binary = true
      second.unmeasured = 'binary'
      last.complexity = { before: 1, after: 4, delta: 3, functions: [] }
      last.ranges = [{ oldStart: 1, newStart: 1, deleted: 1, added: 1 }]
      c.findings = Array.from({ length: 201 }, () => ({
        rule: 'flag',
        detail: 'x',
        severity: 'medium',
      }))
      c.baseline = {
        findings: [
          {
            rule: 'Initial measurement',
            detail: 'initial',
            severity: 'medium',
          },
        ],
      }
      changeFiles(root, c, (v) => String(v.delta))
      expect(
        [...root.querySelectorAll('.baseline')].map((n) => n.textContent),
      ).toEqual([expect.stringContaining('Initial measurement')])
      expect(showDiagram).toHaveBeenCalledTimes(0)
      expect(root.querySelectorAll('.fileChange')).toHaveLength(20)
      expect(root.querySelectorAll('.warn')).toHaveLength(20)
      expect(root.querySelectorAll('.range').length).toBeLessThan(44)
      expect(root.textContent).toContain('1–20 of 5,001')
      /**
       * Activate a file pagination control.
       * @param label - Visible control label.
       * @throws If the control is missing.
       */
      function click(label: string) {
        const item = [...root.querySelectorAll('button')].find(
          (n) => n.textContent === label && !n.disabled,
        )
        assertFixture(item, label)
        item.click()
      }
      for (const name of ['ranges', 'functions', 'paths', 'alerts']) {
        click('Next ' + name)
        click('Next ' + name)
        click('Previous ' + name)
        click('Previous ' + name)
      }
      const input = root.querySelector<HTMLInputElement>('input[type="search"]')
      const sort = root.querySelector('select')
      assertFixture(input, 'missing')
      assertFixture(sort, 'missing')
      const leading = [1, 2].map((index) => {
        sort.selectedIndex = index
        sort.dispatchEvent(new Event('input'))
        return root.querySelectorAll('.fileChange').item(0).textContent
      })
      expect(leading).toEqual([
        expect.stringContaining('file-5000'),
        expect.stringContaining('file-5000'),
      ])
      sort.selectedIndex = 3
      sort.dispatchEvent(new Event('input'))
      input.value = 'src-0/file-1'
      input.dispatchEvent(new Event('input'))
      click('All files')
      const folder = root.querySelector('.footprint button')
      assertFixture(folder instanceof HTMLButtonElement)
      folder.click()
      expect(root.textContent).toContain('501 matching')
      click('All files')
      for (const [term, expected] of [
        ['unknown', 0],
        ['file-5000', 1],
      ] as const) {
        input.value = term
        input.dispatchEvent(new Event('input'))
        expect(root.querySelectorAll('.fileChange')).toHaveLength(expected)
      }
      click('Map this file')
      expect(showDiagram).toHaveBeenCalledExactlyOnceWith(
        expect.anything(),
        expect.objectContaining({ files: [last] }),
      )
      changeFiles(root, { ...c, files: [], findings: [] }, () => '-')
    })
  })
})
