/** @file Benchmark cold, repeated and filtered role queries on deterministic histories. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { mkdirSync, writeFileSync } from 'node:fs'
import type { Commit, Report, View } from '@commit-fit/domain'
import { roleQuery, insights, views } from '../packages/reporting/src/index.js'

describe('report-performance.ts', () => {
  const template: Commit = {
    id: 'a',
    name: 'Alex',
    author: 'a',
    email: '',
    date: '2026-02-02T00:00:00Z',
    parents: [],
    title: 'a',
    subject: '',
    type: 'feat',
    scope: '',
    summary: '',
    feature: 'x',
    reviewed: 'rules',
    links: [],
    added: 1,
    deleted: 0,
    files: [],
    findings: [],
  }

  /**
   * Build a linear repository with 100 rotating source paths and one insertion per commit.
   * @param size - Number of revisions.
   * @returns A report whose fixture construction is excluded from the timings.
   */
  function history(size: number): Report {
    const commits = Array.from({ length: size }, (_, i): Commit => ({
      ...template,
      id: String(i),
      parents: i ? [String(i - 1)] : [],
      files: [
        {
          path: 'src/file-' + String(i % 100) + '.ts',
          folder: 'src',
          area: 'src',
          ranges: [{ oldStart: 0, newStart: 1, added: 1, deleted: 0 }],
          added: 1,
          deleted: 0,
          binary: false,
        },
      ],
    }))
    return {
      repo: 'synthetic',
      head: String(size - 1),
      provider: 'offline',
      generated: 'today',
      commits,
      profiles: [],
    }
  }

  /**
   * Include parent indexing and role projection on the cold path. Re-query with new arrays, then change selection.
   * @param report - Fixed history.
   * @param view - Default role configuration.
   * @returns Milliseconds per operation, excluding assertions.
   */
  function profile(report: Report, view: View) {
    const rows = report.commits
    const start = performance.now()
    const query = roleQuery(report)
    const first = query(rows, view)
    const coldMs = performance.now() - start
    expect(first.nonMerge).toBe(rows.length)
    expect(Object.keys(first.panels)).toEqual(view.panels)
    const repeat = Array.from({ length: 7 }, () => {
      const begin = performance.now()
      const next = query(rows.slice(), view)
      const elapsed = performance.now() - begin
      for (const key of view.panels)
        expect(next.panels[key]).toBe(first.panels[key])
      return elapsed
    })
    const warmMedianMs = Number(repeat.sort((a, b) => a - b)[3])
    const subset = rows.slice(-1000)
    const begin = performance.now()
    const filtered = query(subset, view)
    const filteredMs = performance.now() - begin
    expect(filtered.nonMerge).toBe(1000)
    expect(firstWork(filtered) ?? firstSample(filtered)).toBe(
      view.panels.includes('work') ? 1000 : report.head,
    )
    return { role: view.name, coldMs, warmMedianMs, filteredMs }
  }

  type Result = ReturnType<ReturnType<typeof roleQuery>>

  /**
   * Read the leading figure of the work panel.
   * @param result - Role query result.
   * @returns The first work value, or undefined when the role omits the panel.
   */
  function firstWork(result: Result) {
    return result.panels.work?.at(0)?.value
  }

  /**
   * Read the first sampled outcome of the comparison.
   * @param result - Role query result.
   * @returns The sampled revision, or undefined without a comparison.
   */
  function firstSample(result: Result) {
    return result.comparison?.outcomes.samples[0]?.id
  }

  /**
   * Exercise the coupling panels with repeated or disjoint paths around the batch limit.
   * @param repeated - Whether eligible revisions touch the same thirty paths.
   * @returns Latency and observed heap changes for the cold queries.
   */
  function couplingProfile(repeated: boolean) {
    const report = history(601)
    report.commits = report.commits.map((c, i) => ({
      ...c,
      files: c.files.flatMap((file) =>
        Array.from({ length: i === 600 ? 31 : 30 }, (_, j) => ({
          ...file,
          path: String(repeated ? 0 : i) + '/' + String(j),
        })),
      ),
    }))
    const roles = views.filter((v) =>
      ['Engineering', 'Development'].includes(v.name),
    )
    expect(roles).toHaveLength(2)
    const pairs = repeated ? 435 : 0
    const leading = repeated ? [600] : []
    return roles.map((view) => {
      const before = process.memoryUsage().heapUsed
      const start = performance.now()
      const result = roleQuery(report)(report.commits, view)
      const coldMs = performance.now() - start
      const heapDeltaMiB = (process.memoryUsage().heapUsed - before) / 1048576
      expect(result.skipped).toBe(1)
      expect(result.budgetSkipped).toBe(0)
      const coupling = result.panels.coupling ?? []
      expect(result.panels.coupling).toHaveLength(pairs)
      expect(coupling.slice(0, 1).map((pair) => pair.ids.length)).toEqual(
        leading,
      )
      expect(coldMs).toBeLessThan(2000)
      expect(heapDeltaMiB).toBeLessThan(64)
      return { role: view.name, repeated, coldMs, heapDeltaMiB }
    })
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('roleQuery', () => {
    it('should bound role queries through 200,000 revisions', () => {
      const selected = views.filter((v) =>
        ['Delivery', 'AI engineering'].includes(v.name),
      )
      expect(selected).toHaveLength(2)
      const results = [10000, 20000, 100000, 200000].map((size) => {
        const report = history(size)
        const roles = selected.map((view) => profile(report, view))
        const begin = performance.now()
        const full = insights(report)
        const fullMs = performance.now() - begin
        expect(full.panels.work[0]?.value).toBe(size)
        expect(full.paths).toBe(100)
        return { size, fullMs, roles }
      })
      mkdirSync('test-results', { recursive: true })
      writeFileSync(
        'test-results/performance.json',
        JSON.stringify(
          {
            node: process.version,
            platform: process.platform,
            results,
            coupling: [...couplingProfile(false), ...couplingProfile(true)],
          },
          null,
          2,
        ),
      )
      for (const { size, roles } of results)
        for (const role of roles) {
          expect(role.coldMs).toBeLessThan(500 + size / 80)
          expect(role.warmMedianMs).toBeLessThan(100)
          expect(role.filteredMs).toBeLessThan(250)
        }
    }, 60000)
  })
})
