/** @file Validate interval overlap, first-parent sampling and artifact exclusions. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import fc from 'fast-check'
import { defaults, reportingSchema, type Commit } from '@commit-fit/domain'
import { changeOutcomes, replaced } from './change-outcomes.js'

describe('change-outcomes.ts', () => {
  const file = {
    path: 'a.ts',
    area: 'src',
    folder: '.',
    added: 5,
    deleted: 0,
    binary: false,
    ranges: [
      { oldStart: 1, newStart: 1, added: 2, deleted: 0 },
      { oldStart: 5, newStart: 7, added: 3, deleted: 0 },
    ],
  }

  const edit = {
    ...file,
    added: 0,
    deleted: 5,
    ranges: [
      { oldStart: 1, newStart: 1, deleted: 1, added: 0 },
      { oldStart: 5, newStart: 4, deleted: 4, added: 0 },
    ],
  }

  const revision: Commit = {
    id: '1',
    parents: ['root'],
    files: [file],
    added: 5,
    deleted: 0,
    type: 'feat',
    subject: 'change',
    title: 'change',
    author: 'a',
    email: '',
    name: '',
    date: 'now',
    scope: '',
    summary: '',
    feature: '',
    links: [],
    findings: [],
    reviewed: 'rules',
  }

  /**
   * Follow the first revision with a child that differs in the given fields.
   * @param extra - Fields that distinguish the second revision.
   * @returns Two-revision history, oldest first.
   */
  const followed = (extra: Partial<Commit>): Commit[] => [
    revision,
    { ...revision, id: '2', parents: ['1'], ...extra },
  ]

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('replaced', () => {
    it('should intersect intervals across insertions without enumerating changed lines', () => {
      expect(replaced(file, edit)).toBe(3)
      expect(
        replaced(file, {
          ...edit,
          deleted: 15,
          ranges: [{ oldStart: 1, newStart: 0, deleted: 15, added: 0 }],
        }),
      ).toBe(5)
      expect(replaced(file, { ...edit, deleted: 1 })).toBeNull()
      expect(replaced({ ...file, added: 3 }, edit)).toBeNull()
    })
    it('should match an independent line-set oracle for interval overlap', () => {
      const positions = fc.uniqueArray(fc.integer({ min: 1, max: 1000 }), {
        maxLength: 60,
      })
      fc.assert(
        fc.property(positions, positions, (a, b) => {
          const left = a.toSorted((x, y) => x - y),
            right = b.toSorted((x, y) => x - y)
          const added = {
            ...file,
            added: a.length,
            ranges: left.map((newStart) => ({
              newStart,
              oldStart: 0,
              added: 1,
              deleted: 0,
            })),
          }
          const removed = {
            ...edit,
            deleted: b.length,
            ranges: right.map((oldStart) => ({
              oldStart,
              newStart: 0,
              added: 0,
              deleted: 1,
            })),
          }
          expect(replaced(added, removed)).toBe(
            a.filter((i) => b.includes(i)).length,
          )
        }),
        { numRuns: 150, seed: 491 },
      )
    })
  })

  describe('changeOutcomes', () => {
    it('should exclude synthetic artifacts, unrelated branches and unlocated warnings', () => {
      const score = {
        before: 35,
        after: 36,
        delta: 1,
        functions: [
          { name: 'a', before: 22, after: 10, delta: -12 },
          { name: 'b', before: 0, after: 13, delta: 13 },
        ],
      }
      const files = [
        { ...edit, complexity: score },
        { ...file, path: 'generated' },
        { ...file, path: 'b.ts' },
      ]
      const parent = {
        ...revision,
        files: [
          file,
          { ...file, path: 'generated' },
          { ...file, binary: true },
          { ...file, path: 'empty', added: 0 },
        ],
      }
      const tip: Commit = {
        ...revision,
        id: '3',
        parents: ['2'],
        files,
        added: 10,
        deleted: 5,
        findings: [
          {
            rule: 'x',
            detail: 'y',
            severity: 'medium',
            location: { path: 'a.ts', basis: 'syntax' },
          },
        ],
      }
      const commits = [
        { ...revision, id: 'root', parents: [] },
        parent,
        { ...revision, id: 'side' },
        { ...revision, id: '2', parents: ['1', 'side'] },
        tip,
      ]
      const settings = reportingSchema.parse({
        outcomes: { artifactPaths: ['generated'] },
      })
      const results = changeOutcomes(commits, commits, settings)
      expect(results.samples.map((x) => x.id)).toEqual(['3', '1'])
      expect(results.samples[0]).toMatchObject({ rates: { edits: null } })
      const direct = { ...tip, parents: ['1'] }
      const sample = changeOutcomes([parent, direct], [direct], settings)
        .samples[0]
      const third: unknown = expect.closeTo(100 / 3)
      expect(sample).toMatchObject({
        generated: 5,
        rates: {
          edits: 60,
          repeat: 50,
          flagged: 50,
          growth: 20,
          crossings: 20,
          offset: 100,
          generated: third,
        },
      })
      expect(changeOutcomes([parent, direct], [], settings).samples).toEqual([])
    })
    it('should reject gaps and incomplete ranges and limit comparison depth', () => {
      const broken = {
        ...revision,
        id: '2',
        parents: ['1'],
        files: [{ ...edit, ranges: [] }],
      }
      for (const files of [[file], [], [{ ...file, added: 0 }]]) {
        const series = [{ ...revision, files }, broken]
        expect(
          changeOutcomes(series, series, defaults.reporting).samples[0],
        ).toMatchObject({ rates: { edits: null } })
      }
      const chain = Array.from({ length: 40 }, (_, i) => ({
        ...revision,
        id: String(i + 1),
        parents: [String(i)],
      }))
      const result = changeOutcomes(chain, chain, defaults.reporting)
      expect(result.samples).toHaveLength(31)
      expect(result.rows).toHaveLength(6)
      expect(result.rows[0]).toMatchObject({ status: 'In range' })
      expect(
        changeOutcomes([revision], [revision], defaults.reporting).samples[0],
      ).toMatchObject({ rates: { edits: null } })
    })
    it('should withhold repeat and overlap rates after a generated-only change', () => {
      const series = followed({ files: [{ ...file, path: 'b.ts' }] })
      const policy = reportingSchema.parse({
        outcomes: { artifactPaths: ['a.ts'] },
      })
      expect(changeOutcomes(series, series, policy).samples[0]).toMatchObject({
        rates: { edits: null, repeat: null, flagged: 0 },
      })
    })
    it('should exclude generated and binary changes from improvement', () => {
      const policy = reportingSchema.parse({
        outcomes: { artifactPaths: ['demo.html'] },
      })
      for (const next of [
        { ...file, path: 'demo.html' },
        { ...file, binary: true },
      ]) {
        const series = followed({ files: [next] })
        expect(changeOutcomes(series, series, policy).samples[0]).toMatchObject(
          { rates: { edits: null } },
        )
      }
    })
    it('should retain units, traceable review guidance and measured denominators', () => {
      const series = followed({
        files: [{ ...file, added: 2, deleted: 6, path: 'demo.html' }],
        added: 2,
        deleted: 6,
      })
      const policy = reportingSchema.parse({
        outcomes: { artifactPaths: ['demo.html'] },
      })
      const result = changeOutcomes(series, series, policy)
      expect(result.rows.map((r) => r.unit)).toEqual([
        '%',
        '%',
        '%',
        'CC / 100 lines',
        'per 100 lines',
        '%',
        '%',
      ])
      for (const row of result.rows) {
        expect(row.name.length).toBeGreaterThan(3)
        expect(row.action.length).toBeGreaterThan(12)
      }
      expect(result.samples[0]).toMatchObject({ rates: { generated: 100 } })
      const tip = { ...revision, id: 'merge', parents: ['1', '2'] }
      const merged = series.concat(tip)
      expect(changeOutcomes(merged, merged, policy).samples[0]).toMatchObject({
        id: '2',
      })
    })
    it('should compare exact boundaries, decreases, removals and gains without denominator leakage', () => {
      const series = [
        {
          ...revision,
          files: [
            {
              ...file,
              complexity: {
                before: 25,
                after: 25,
                delta: 0,
                functions: [
                  { name: 'a', before: 10, after: 9, delta: -1 },
                  { name: 'b', before: 9, after: 10, delta: 1 },
                  { name: 'c', before: 10, after: 10, delta: 0 },
                  { name: 'd', before: 10, after: 0, delta: -10 },
                  { name: 'e', before: 9, after: 5, delta: -4 },
                  { name: 'f', before: 10, after: 11, delta: 1 },
                ],
              },
            },
            {
              ...file,
              path: 'b.ts',
              complexity: {
                before: 11,
                after: 9,
                delta: -2,
                functions: [{ name: 'a', before: 11, after: 9, delta: -2 }],
              },
            },
          ],
        },
      ]
      const [sample] = changeOutcomes(
        series,
        series,
        defaults.reporting,
      ).samples
      expect(sample).toMatchObject({
        rates: { growth: 0, crossings: 10, offset: 50 },
      })
    })
  })
})
