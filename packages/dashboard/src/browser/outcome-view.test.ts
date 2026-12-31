// @vitest-environment jsdom
/** @file Verify outcome filters, costs, empty states and revision links. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { type Report, reportingSchema } from '@commit-fit/domain'
import { insights } from '@commit-fit/reporting'
import { analyze } from '@commit-fit/analysis'
import { outcomeView } from './outcome-view.js'
import { ok as assertFixture } from 'node:assert/strict'

describe('outcome-view.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('outcomeView', () => {
    it('should switch from history to trials, drill into the right task and explain confidence', () => {
      const root = document.createElement('div')
      const open = vi.fn()
      const base: Report = {
        repo: 'sample',
        generated: 'now',
        head: '7',
        provider: 'offline',
        commits: [],
        profiles: [],
      }
      outcomeView(root, insights(base), false, open)
      expect(root.textContent).toContain('No single-parent')
      /**
       * Click one outcome action.
       * @param label - Visible label prefix.
       * @throws For a missing action.
       */
      function click(label: string) {
        const button = Array.from(root.querySelectorAll('button')).find((b) =>
          b.textContent.startsWith(label),
        )
        assertFixture(button, label)
        button.click()
      }
      /**
       * Read the text of one rendered element.
       * @param selector - CSS selector for the element.
       * @returns Its text content.
       * @throws For a missing element.
       */
      function shown(selector: string) {
        const node = root.querySelector(selector)
        assertFixture(node, selector)
        return node.textContent
      }
      click('Agent trials')
      expect(root.textContent).toContain('No linked agent')
      root.replaceChildren()
      const commits = Array.from({ length: 8 }, (_, i) =>
        analyze({
          id: String(i),
          subject: 'fix: sample',
          parents: i ? [String(i - 1)] : [],
          name: 'dev',
          email: '',
          date: 'now',
          message: '',
          files: [{ path: 'a.ts', added: 1, deleted: 1, binary: false }],
          diff: '',
        }),
      )
      const trial = {
        variant: 'baseline' as const,
        acceptance: 1 as const,
        complexity: 4,
        tokens: 100,
        elapsedMs: 2000,
        modelCalls: 2,
        toolCalls: 6,
        referenceMatch: 1,
        failures: [],
        tools: {},
      }
      const newer = {
        ...trial,
        variant: 'candidate' as const,
        tokens: 20,
        modelCalls: 4,
      }
      const report: Report = {
        ...base,
        commits,
        reporting: reportingSchema.parse({
          outcomes: { minimumTrials: 2, artifactPaths: ['generated'] },
        }),
        experiments: [
          {
            pr: 'PR',
            head: '7',
            base: '0',
            model: 'test',
            provider: 'internal',
            generated: 'now',
            baselineHash: 'a',
            candidateHash: 'b',
            results: [
              {
                id: 'one',
                commits: ['7'],
                oracle: 'docker',
                trials: [trial, newer, trial, { ...newer, acceptance: 0 }],
                summary: [
                  {
                    metric: 'tokens',
                    pairs: 7,
                    wins: 7,
                    losses: 0,
                    medianSaved: 1,
                    medianPercent: 1,
                  },
                ],
              },
              {
                id: 'two',
                commits: ['5'],
                oracle: 'docker',
                trials: [trial, newer, newer, trial],
                summary: [],
              },
            ],
          },
        ],
      }
      const result = insights(report)
      outcomeView(root, result, true, open)
      expect(root.textContent).toContain('Unverified claims')
      expect(root.textContent).toContain('Reported Docker acceptance')
      expect(root.textContent).toContain('Acceptance fell')
      expect(shown('.outcome-item')).toContain('Acceptance')
      expect(shown('.mixed')).toContain('Trade-off')
      expect(root.textContent).toContain('Tokens per pass')
      expect(shown('.mixed')).toContain('Tokens per pass')
      click('Next tasks')
      expect(root.textContent).toContain('PR / two')
      click('Inspect task')
      expect(open).toHaveBeenCalledExactlyOnceWith('PR / two', ['5'])
      click('Repository history')
      expect(root.textContent).toContain('generated files')
      expect(root.textContent).toContain('Middle half')
      click('Inspect prior changes')
      expect(open).toHaveBeenCalledTimes(2)
      expect(open).toHaveBeenCalledWith('Comparison history', [
        '6',
        '5',
        '4',
        '3',
        '2',
        '1',
      ])
      click('Inspect 7')
      expect(open).toHaveBeenCalledTimes(3)
      expect(open).toHaveBeenCalledWith('Commit 7', ['7'])
      root.replaceChildren()
      outcomeView(
        root,
        insights({ ...base, commits }, commits.slice(-1)),
        false,
        open,
      )
      expect(root.textContent).not.toContain('generated files')
      root.replaceChildren()
      outcomeView(
        root,
        insights({ ...base, commits }, commits.slice(-2)),
        false,
        open,
      )
      expect(shown('.outcome-context')).toContain(
        'Compared with 1 prior change',
      )
      click('Inspect prior')
      expect(open).toHaveBeenLastCalledWith('Comparison history', ['6'])
    })
  })
})
