/** @file Test diagnostic policies and unavailable evidence. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { healthPolicy, type Check, type Report } from '@commit-fit/domain'
import { evaluateHealth } from './health.js'
import { analyze } from './analyze-commit.js'
import { ok as assertFixture } from 'node:assert/strict'

describe('health.ts', () => {
  const report: Report = {
    repo: 'one',
    head: 'id',
    generated: 'now',
    provider: 'offline',
    profiles: [],
    commits: [],
  }

  /**
   * Read the outcome of one check by its identifier.
   * @param checks - Evaluated checks.
   * @param id - Check identifier.
   * @returns Status of the check, or undefined when it is absent.
   */
  function statusOf(checks: readonly Check[], id: string) {
    return checks.find((check) => check.id === id)?.status
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('evaluateHealth', () => {
    it('should preserve unknown evidence, measure maximum function delta and follow links', async () => {
      expect(
        (await evaluateHealth(report)).filter((c) => c.status === 'unknown'),
      ).toHaveLength(6)
      const c = analyze({
        id: 'a',
        name: 'A',
        email: 'a',
        date: 'now',
        message: '',
        subject: 'fix: x',
        parents: [],
        diff: '',
        files: ['a.ts', 'b.ts'].map((path) => ({
          path,
          binary: false,
          added: 2,
          deleted: 0,
        })),
      })
      c.findings.push({ rule: 'sample', detail: 'sample', severity: 'high' })
      const item = c.files[0]
      assertFixture(item)
      const delta = { before: 1, after: 10, delta: 9 }
      item.complexity = {
        ...delta,
        functions: ['A', 'B'].map((name) => ({ name, ...delta })),
      }
      const initial = await evaluateHealth({
        ...report,
        commits: [{ ...c, baseline: { findings: [] } }],
      })
      expect(statusOf(initial, 'complexity-rise')).toBe('unknown')
      expect(statusOf(initial, 'high-priority')).toBe('review')
      const checks = await evaluateHealth({
        ...report,
        commits: [c],
        projects: [
          {
            root: '.',
            ecosystems: [],
            managers: [],
            tools: [],
            libraries: [],
            manifests: [],
            unparsed: ['pom.xml'],
          },
        ],
        automation: {
          workflows: [],
          dependabot: [],
          comparison: {
            captured: 'now',
            keys: [{ name: 'EXAMPLE', state: 'Dependabot older' }],
          },
        },
      })
      const counts = healthPolicy.parse({
        rules: [
          {
            id: 'flag',
            title: 'flags',
            action: 'check',
            severity: 'medium',
            conditions: {
              all: [{ fact: 'flagged', operator: 'greaterThan', value: 0 }],
            },
          },
        ],
      })
      const flagged = await evaluateHealth({ ...report, commits: [c] }, counts)
      expect(flagged.map((check) => check.status)).toEqual(['review'])
      expect(checks[3]).toMatchObject({
        status: 'review',
        observations: {
          'complexity-rise': { value: 9, examples: [{ commit: 'a' }] },
        },
      })
    })
    it('should run custom observations once, combine facts and refuse missing or conflicting plugins', async () => {
      const measure = vi.fn(() => ({ value: 5 }))
      const plugin = { id: 'custom', measure }
      const any = ['custom', 'commits', 'flagged'].map((fact) => ({
        fact,
        value: 2,
        operator: 'greaterThan',
      }))
      const policy = healthPolicy.parse({
        rules: ['first', 'second'].map((id) => ({
          id,
          title: id,
          action: 'review',
          severity: 'high',
          conditions: { any },
        })),
      })
      const results = await evaluateHealth(report, policy, [plugin])
      expect(results.map((check) => check.status)).toEqual(['review', 'review'])
      expect(measure).toHaveBeenCalledExactlyOnceWith(report)
      await expect(evaluateHealth(report, policy, [])).rejects.toThrow(
        'Unknown',
      )
      await expect(
        evaluateHealth(report, policy, [plugin, plugin]),
      ).rejects.toThrow('Duplicate')
    })
  })
})
