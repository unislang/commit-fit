/** @file Check measured declines and independent documentation, review and security signals. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import {
  gradingDefaults,
  type Commit,
  type Report,
  type Evidence,
} from '@commit-fit/domain'
import { gradeEvidence } from './grade-evidence.js'

describe('grade-evidence.ts', () => {
  const day = '2026-01-01T00:00:00Z'

  const file = {
    path: 'src/a.ts',
    role: 'source' as const,
    added: 2,
    deleted: 1,
    ranges: [],
    binary: false,
    area: 'code',
    folder: 'src',
  }

  const commit: Commit = {
    id: 'x',
    date: day,
    parents: ['p'],
    author: 'a',
    name: '',
    email: '',
    scope: '',
    summary: '',
    feature: '',
    title: '',
    subject: '',
    type: 'feat',
    files: [file],
    findings: [],
    links: [],
    added: 2,
    deleted: 1,
    reviewed: 'rules',
  }

  const event: Evidence = {
    commit: 'x',
    date: day,
    kind: 'quality',
    label: 'Check',
    source: 'CI',
    status: 'verified',
  }

  /**
   * Evaluate one revision against events observed by the end of its window.
   * @param evidence - External events.
   * @returns Bound observer for fixture revisions.
   */
  function observer(...evidence: Evidence[]) {
    const report: Report = {
      head: 'x',
      repo: 'r',
      generated: day,
      commits: [commit],
      profiles: [],
      provider: 'offline',
      evidence,
    }
    return gradeEvidence(
      report,
      gradingDefaults,
      new Map([['x', Date.parse(day)]]),
      Date.parse(day),
    )
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('gradeEvidence', () => {
    it('should distinguish missing evidence and recorded declines, with critical taking precedence', () => {
      const missing = observer(event, {
        ...event,
        measurements: { assertions: { before: 3, after: 2 } },
      })(commit)
      expect(missing.verification.flagged).toBeUndefined()
      expect(missing.maintainability.flagged).toBeUndefined()
      const stable = observer()({
        ...commit,
        files: [
          {
            ...file,
            complexity: { before: 1, after: 1, delta: 0, functions: [] },
          },
        ],
      })
      expect(stable.maintainability).toEqual({ possible: true, flagged: false })
      expect(missing.safety.flagged).toBeUndefined()
      const observe = observer(
        { ...event, kind: 'incident', status: 'confirmed-critical' },
        { ...event, kind: 'review', status: 'cleared' },
        { ...event, kind: 'security', status: 'passed' },
        {
          ...event,
          measurements: { mutationScore: { before: 75, after: 70 } },
        },
      )
      const result = observe(commit)
      expect(result.verification.flagged).toBe(true)
      expect(result.safety.critical).toBe(true)
      expect(result.security.flagged).toBe(false)
      expect(
        observer({ ...event, kind: 'review', status: 'confirmed-defect' })(
          commit,
        ).safety.flagged,
      ).toBe(true)
      expect(
        observer({ ...event, kind: 'task' })(commit).safety.flagged,
      ).toBeUndefined()
    })
    it('should tie each signal to an eligible opportunity and honors file roles', () => {
      const observe = observer()
      const fn = { before: 9, after: 10, delta: 1 }
      const measured = {
        ...file,
        complexity: { ...fn, functions: [{ ...fn, name: 'lookup' }] },
      }
      const change: Commit = {
        ...commit,
        files: [measured],
        tags: ['API contract'],
        reviewed: 'full',
        findings: [
          { rule: 'DIFF defect signal', detail: 'review', severity: 'medium' },
        ],
      }
      expect(observe(change).safety.flagged).toBe(true)
      expect(observe(change).maintainability.flagged).toBe(true)
      expect(observe(change).documentation.flagged).toBe(true)
      expect(
        observe({ ...change, files: [measured, { ...file, role: 'docs' }] })
          .documentation.flagged,
      ).toBe(false)
      expect(observe({ ...change, files: [] }).maintainability.possible).toBe(
        false,
      )
      expect(
        observe({
          ...change,
          files: [
            {
              ...measured,
              complexity: {
                ...fn,
                functions: [{ ...fn, name: 'fn', after: 8 }],
              },
            },
          ],
        }).maintainability.flagged,
      ).toBe(false)
    })
  })
})
