// @vitest-environment jsdom
/** @file Verify ranked evidence navigation, paging, empty selections and change comparisons. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { analyze } from '@commit-fit/analysis'
import { reviewQueue } from './review-queue.js'
import { ok as assertFixture } from 'node:assert/strict'

describe('review-queue.ts', () => {
  /**
   * Locate an element that the scenario depends on.
   * @param root - Rendered review panel.
   * @param selector - CSS selector for the expected element.
   * @returns The matching element.
   * @throws If the element was not rendered.
   */
  function required(root: HTMLElement, selector: string) {
    const node = root.querySelector<HTMLElement>(selector)
    assertFixture(node, 'missing ' + selector)
    return node
  }

  /**
   * Locate the first two buttons of a paired control.
   * @param root - Rendered review panel.
   * @param selector - CSS selector matching both buttons.
   * @returns The two buttons in document order.
   * @throws If fewer than two buttons were rendered.
   */
  function pair(root: HTMLElement, selector: string) {
    const [first, second] = root.querySelectorAll<HTMLButtonElement>(selector)
    assertFixture(first, 'missing first ' + selector)
    assertFixture(second, 'missing second ' + selector)
    return [first, second] as const
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('reviewQueue', () => {
    it('should page historical findings and link to both sides of a repeat and measured improvements', () => {
      const root = document.createElement('section')
      document.body.replaceChildren(root)
      const open = vi.fn()
      const report = {
        head: 'abc',
        provider: 'offline',
        generated: 'now',
        repo: 'example',
        profiles: [],
        commits: [],
      }
      reviewQueue(root, report, open)
      expect(root.children).toHaveLength(0)
      const first = analyze({
        id: 'first',
        date: 'now',
        parents: [],
        name: 'A',
        email: '',
        subject: 'fix',
        message: '',
        diff: '',
        files: [{ path: 'file.ts', binary: false, added: 1, deleted: 0 }],
      })
      const finding = {
        rule: 'Nested conditional',
        severity: 'medium' as const,
        detail: 'nesting increased',
        location: { path: 'file.ts', basis: 'measurement' as const },
      }
      first.findings = [finding]
      const file = first.files[0]
      assertFixture(file, 'missing test file')
      const score = { before: 11, after: 7, delta: -4 }
      const second = {
        ...first,
        id: 'abc',
        parents: ['first'],
        files: [
          {
            ...file,
            complexity: { ...score, functions: [{ ...score, name: 'run' }] },
          },
        ],
        findings: [
          finding,
          ...Array.from({ length: 15 }, () => ({
            rule: 'test',
            severity: 'medium' as const,
            detail: 'sample',
          })),
        ],
      }
      reviewQueue(root, { ...report, commits: [first, second] }, open)
      const [all, reduced] = pair(root, '.review-modes button')
      const [prev, next] = pair(root, '.review-pages button')
      const elevated = required(root, '.review-filters .tone-Elevated')
      expect(root.querySelectorAll('li')).toHaveLength(5)
      expect(required(root, 'li').textContent).toContain('Elevated')
      expect(required(root, '.review-guide').textContent).toContain('priority')
      expect(required(root, '.review-prompt').textContent).toContain(
        '1 priority finding out of 17',
      )
      root
        .querySelectorAll('li:first-child button')
        .forEach((b) => b.dispatchEvent(new Event('click')))
      expect(open.mock.calls).toEqual([['abc'], ['first']])
      next.click()
      next.click()
      next.click()
      expect(document.activeElement).toBe(prev)
      prev.click()
      prev.click()
      prev.click()
      expect(document.activeElement).toBe(next)
      elevated.click()
      expect(elevated.getAttribute('aria-pressed')).toBe('true')
      expect(root.querySelectorAll('li')).toHaveLength(1)
      elevated.click()
      expect(root.querySelectorAll('li')).toHaveLength(5)
      all.click()
      reduced.click()
      expect(reduced.getAttribute('aria-pressed')).toBe('true')
      expect(
        required(root, '.review-guide .tone-Caution').textContent,
      ).toContain('≥ 10')
      expect(
        required(root, '.review-guide .tone-Improved').textContent,
      ).toContain('< 10')
      expect(root.querySelectorAll('li')).toHaveLength(1)
      expect(
        [...root.querySelectorAll('.review-bar b')].map(
          (value) => value.textContent,
        ),
      ).toEqual(['11', '7'])
      expect(root.textContent).toContain('3 points below threshold')
      expect(root.textContent).toContain('Net file change -4')
      first.findings = [
        {
          ...finding,
          rule: 'Complexity increase',
          location: { ...finding.location, symbol: 'run', after: 11 },
        },
      ]
      const initial = { before: 0, after: 11, delta: 11 }
      first.files = [
        {
          ...file,
          complexity: { ...initial, functions: [{ ...initial, name: 'run' }] },
        },
      ]
      root.replaceChildren()
      reviewQueue(
        root,
        { ...report, commits: [first, { ...second, findings: [] }] },
        open,
      )
      const later = [
        ...root.querySelectorAll<HTMLButtonElement>('li button'),
      ].find((button) => button.textContent.startsWith('Later reduction'))
      assertFixture(later, 'missing later reduction link')
      later.click()
      expect(open).toHaveBeenLastCalledWith('abc')
      root.replaceChildren()
      reviewQueue(
        root,
        {
          ...report,
          commits: [
            {
              ...first,
              findings: [{ ...finding, severity: 'high' }, ...first.findings],
            },
          ],
        },
        open,
      )
      expect(required(root, '.review-prompt').textContent).toContain(
        '2 priority findings',
      )
      first.findings = [finding]
      root.replaceChildren()
      reviewQueue(root, { ...report, commits: [first] }, open)
      expect(required(root, '.review-prompt').textContent).toContain(
        'No high or elevated',
      )
      first.findings = []
      first.baseline = { findings: [finding] }
      root.replaceChildren()
      reviewQueue(root, { ...report, commits: [first] }, open)
      expect(root.textContent).toContain('No matching evidence')
    })
  })
})
