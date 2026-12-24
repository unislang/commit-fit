/** @file Verify localized change log summary, detail, context and window text. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { analyze } from '@commit-fit/analysis'
import type { Commit } from '@commit-fit/domain'
import {
  contextLines,
  detailLines,
  summaryStats,
  transition,
  windowStatus,
} from './change-log-text.js'

describe('change-log-text.ts', () => {
  // Clear generated findings so each case controls its own alerts.
  const base: Commit = {
    ...analyze({
      id: 'abc123',
      parents: [],
      name: 'Author',
      email: 'author@example.org',
      date: '2026-01-01',
      subject: 'feat: add search',
      message: '',
      files: [
        { path: 'src/a.ts', added: 3, deleted: 1, binary: false },
        { path: 'src/b.ts', added: 1, deleted: 0, binary: false },
      ],
      diff: '',
    }),
    findings: [],
  }
  const complexity = { before: 3, after: 5, delta: 2, measured: 1 }
  const changed: Commit = { ...base, complexity }
  const baseline: Commit = { ...base, complexity, baseline: { findings: [] } }
  const finding = {
    rule: 'Long Method',
    severity: 'medium',
    detail: 'x',
  } as const
  /**
   * Format a delta with an explicit sign for positive values.
   * @param delta - Change in a score.
   * @returns Signed text.
   */
  const signed = (delta: number) => `+${String(delta)}`
  /**
   * Give each file of the base commit a project and language.
   * @param count - Number of distinct projects.
   * @returns Commit whose files cover the requested projects.
   */
  const withProjects = (count: number): Commit => ({
    ...base,
    files: base.files.slice(0, 1).flatMap((file) =>
      Array.from({ length: count }, (_, i) => ({
        ...file,
        path: `p${String(i)}/a.ts`,
        project: `p${String(i)}`,
        language: 'TypeScript',
      })),
    ),
  })

  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('transition', () => {
    it('should format before, after and the signed change', () => {
      expect(transition({ before: 1200, after: 5, delta: -1195 }, String)).toBe(
        '1,200 → 5 (-1195)',
      )
    })
  })

  describe('summaryStats', () => {
    it('should report file and line totals for a plain commit', () => {
      expect(summaryStats(base, signed)).toEqual([
        { text: '2 files · 5 lines  (+4 / −1)', cls: 'mono' },
      ])
    })

    it('should use the singular for one file', () => {
      expect(
        summaryStats({ ...base, files: base.files.slice(0, 1) }, signed)[0],
      ).toEqual({
        text: '1 file · 5 lines  (+4 / −1)',
        cls: 'mono',
      })
    })

    it('should mark an unavailable diff instead of reporting zero lines', () => {
      expect(
        summaryStats({ ...base, diffUnavailable: 'shallow' }, signed),
      ).toEqual([{ text: 'Diff unavailable · shallow history', cls: 'warn' }])
    })

    it.each([
      ['a measured change', changed, 'ΔCC +2'],
      ['a baseline', baseline, 'Baseline CC 5'],
    ])('should describe complexity for %s', (_, commit, label) => {
      expect(summaryStats(commit, signed)[1]).toEqual({
        text: label,
        cls: 'mono',
      })
    })

    it.each([
      [1, '1 alert'],
      [2, '2 alerts'],
    ])('should count %i findings as alerts', (count, label) => {
      const lines = summaryStats(
        { ...base, findings: Array.from({ length: count }, () => finding) },
        signed,
      )
      expect(lines.at(-1)).toEqual({ text: label, cls: 'warn' })
    })
  })

  describe('detailLines', () => {
    it('should start with identity and review scope without complexity', () => {
      expect(detailLines(base, signed)).toEqual([
        { text: 'abc123 · feat: add search' },
        { text: base.feature + ' · ' + base.reviewed + ' · ' + base.summary },
      ])
    })

    it.each([
      [
        'a measured change',
        changed,
        'Cyclomatic complexity 3 → 5 (+2) · 1 of 2 files measured',
      ],
      [
        'a baseline',
        baseline,
        'Cyclomatic complexity baseline 5 · 1 of 2 files measured',
      ],
    ])('should describe complexity first for %s', (_, commit, label) => {
      expect(detailLines(commit, signed)[0]).toEqual({ text: label })
    })

    it('should warn when only part of the patch was reviewed', () => {
      expect(
        detailLines({ ...base, reviewed: 'partial' }, signed).at(-1),
      ).toEqual({
        text: 'Partial model review. Only the beginning of the patch fit the model budget. File totals and rule checks cover the full change.',
        cls: 'warn',
      })
    })
  })

  describe('contextLines', () => {
    it('should list populated fields only', () => {
      expect(contextLines(withProjects(2))).toEqual([
        'Project · p0, p1',
        'Language · TypeScript',
      ])
    })

    it('should show twelve values and count the rest', () => {
      expect(contextLines(withProjects(13))[0]).toBe(
        'Project · p0, p1, p2, p3, p4, p5, p6, p7, p8, p9, p10, p11 and 1 more',
      )
    })
  })

  describe('windowStatus', () => {
    it('should describe a one-based visible range', () => {
      expect(windowStatus(0, 50, 10003)).toBe('1–50 of 10,003 commits')
    })
  })
})
