/** @file Test what revisions and their files contribute to each health concern. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChangedFile, Commit } from '@commit-fit/domain'
import {
  amount,
  changesSource,
  commitFacts,
  concernKeys,
  emptyPulse,
  eventKeys,
  fileChange,
  isCorrective,
  lacksTests,
  tally,
} from './concern-measures.js'

describe('concern-measures.ts', () => {
  /**
   * Describe one changed path.
   * @param path - Repository-relative path.
   * @param extra - Field overrides.
   * @returns Changed file fixture.
   */
  const file = (
    path: string,
    extra: Partial<ChangedFile> = {},
  ): ChangedFile => ({
    path,
    added: 6,
    deleted: 2,
    binary: false,
    ranges: [],
    folder: 'src',
    area: 'src',
    ...extra,
  })
  /**
   * Create a revision touching the supplied files.
   * @param files - Changed paths.
   * @param extra - Field overrides.
   * @returns Commit fixture.
   */
  const commit = (
    files: ChangedFile[],
    extra: Partial<Commit> = {},
  ): Commit => ({
    id: 'c1',
    date: '2025-01-01',
    files,
    name: 'A',
    email: 'a',
    parents: [],
    subject: 's',
    type: 'feat',
    title: 't',
    scope: '',
    summary: '',
    added: 20,
    deleted: 5,
    author: 'a',
    feature: '',
    reviewed: 'rules',
    findings: [],
    links: [],
    ...extra,
  })
  /**
   * Create a finding, optionally tied to a path.
   * @param path - Located path, when known.
   * @returns Finding fixture.
   */
  const finding = (path?: string) => ({
    rule: 'r',
    detail: 'd',
    severity: 'high' as const,
    ...(path ? { location: { path, basis: 'syntax' as const } } : {}),
  })
  const source = file('src/a.ts', { role: 'source' })
  const test = file('src/a.test.ts', { role: 'test' })

  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('isCorrective', () => {
    it.each([
      ['fix', true],
      ['regression', true],
      ['revert', true],
      ['defect', true],
      ['feat', false],
      ['docs', false],
    ] as const)('should classify %s as %s', (type, expected) => {
      expect(isCorrective(commit([], { type }))).toBe(expected)
    })
  })

  describe('changesSource', () => {
    it.each([
      [[source], true],
      [[test, file('README.md', { role: 'docs' })], false],
      [[file('src/unknown.ts')], false],
      [[], false],
    ])('should read file roles %#', (files, expected) => {
      expect(changesSource(commit(files))).toBe(expected)
    })
  })

  describe('lacksTests', () => {
    it.each([
      [[source], true],
      [[source, test], false],
      [[test], false],
      [[file('README.md', { role: 'docs' })], false],
    ])(
      'should require source without any test change %#',
      (files, expected) => {
        expect(lacksTests(commit(files))).toBe(expected)
      },
    )
  })

  describe('commitFacts', () => {
    it('should count located findings per path and classify the revision', () => {
      const facts = commitFacts(
        commit([source], {
          type: 'fix',
          findings: [finding('src/a.ts'), finding('src/a.ts'), finding()],
        }),
      )

      expect([...facts.located]).toEqual([['src/a.ts', 2]])
      expect(facts).toMatchObject({ counted: true, corrective: 1, untested: 1 })
    })

    it('should count an inventory baseline toward no concern', () => {
      const facts = commitFacts(
        commit([source], { type: 'fix', baseline: { findings: [] } }),
      )

      expect(facts).toMatchObject({
        counted: false,
        corrective: 0,
        untested: 0,
      })
    })
  })

  describe('fileChange', () => {
    it('should give a source file its share of every concern', () => {
      const row = commit([source], {
        type: 'fix',
        findings: [finding('src/a.ts')],
      })
      const measured = {
        ...source,
        complexity: { before: 2, after: 7, delta: 5, functions: [] },
      }

      expect(fileChange(row, measured, 3, commitFacts(row))).toEqual({
        period: 3,
        id: 'c1',
        added: 6,
        deleted: 2,
        after: 7,
        delta: 5,
        findings: 1,
        corrective: 1,
        untested: 1,
        churn: 8,
      })
    })

    it('should leave unmeasured, unlocated and non-source files at zero', () => {
      const row = commit([source, file('notes.md', { role: 'docs' })])

      expect(
        fileChange(
          row,
          file('notes.md', { role: 'docs' }),
          0,
          commitFacts(row),
        ),
      ).toMatchObject({
        after: null,
        delta: 0,
        findings: 0,
        untested: 0,
        churn: 8,
      })
    })

    it('should keep a baseline level without counting change', () => {
      const row = commit([source], {
        baseline: { findings: [] },
        findings: [finding('src/a.ts')],
      })
      const measured = {
        ...source,
        complexity: { before: 0, after: 9, delta: 9, functions: [] },
      }

      expect(fileChange(row, measured, 0, commitFacts(row))).toMatchObject({
        after: 9,
        delta: 0,
        findings: 0,
        corrective: 0,
        untested: 0,
        churn: 0,
      })
    })
  })

  describe('amount', () => {
    it('should read each concern from one file revision', () => {
      const row = commit([source], {
        type: 'fix',
        findings: [finding('src/a.ts')],
      })
      const change = {
        ...fileChange(row, source, 0, commitFacts(row)),
        delta: -4,
      }

      expect(concernKeys.map((key) => amount(change, key))).toEqual([
        -4, 1, 1, 1, 8,
      ])
    })
  })

  describe('emptyPulse', () => {
    it('should start every counted concern at zero with its own list', () => {
      const pulse = emptyPulse()

      expect(Object.keys(pulse)).toEqual([...eventKeys])
      expect(pulse.findings).toEqual({ amount: 0, commits: [] })
      expect(pulse.findings.commits).not.toBe(pulse.churn.commits)
      expect(emptyPulse()).not.toBe(pulse)
    })
  })

  describe('tally', () => {
    it('should count a revision once per concern it contributes to', () => {
      const pulse = emptyPulse()
      const row = commit([source], {
        type: 'fix',
        findings: [finding('src/a.ts'), finding()],
      })

      tally(pulse, row, commitFacts(row))
      tally(pulse, { ...row, id: 'c2' }, commitFacts(row))

      expect(pulse).toEqual({
        findings: { amount: 4, commits: ['c1', 'c2'] },
        corrective: { amount: 2, commits: ['c1', 'c2'] },
        untested: { amount: 2, commits: ['c1', 'c2'] },
        churn: { amount: 50, commits: ['c1', 'c2'] },
      })
    })

    it('should leave a quiet or baseline revision out of the evidence', () => {
      const pulse = emptyPulse()
      const quiet = commit([test], { added: 0, deleted: 0 })
      const baseline = commit([source], {
        baseline: { findings: [] },
        findings: [finding('src/a.ts')],
      })

      tally(pulse, quiet, commitFacts(quiet))
      tally(pulse, baseline, commitFacts(baseline))

      expect(pulse).toEqual(emptyPulse())
    })
  })
})
