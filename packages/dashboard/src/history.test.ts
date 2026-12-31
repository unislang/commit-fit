/** @file Verify block boundaries, lossless lazy range reads and corruption checks. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { analyze } from '@commit-fit/analysis'
import { encodeSnapshot, readHistory, packed, fileReader } from './history.js'
import { reportSchema, type Report } from '@commit-fit/domain'
import { ok as assertFixture } from 'node:assert/strict'

describe('history.ts', () => {
  const delimiter = '</script><script type="application/json" data-history>'

  const row = analyze({
    id: 'a',
    name: 'n',
    email: 'e',
    parents: [],
    date: 'now',
    subject: '</script>$&',
    message: '',
    diff: '',
    files: [{ path: 'a.ts', added: 1, deleted: 2, binary: false }],
  })

  const base = {
    repo: 'example',
    head: 'a',
    provider: 'offline',
    generated: 'now',
    profiles: [],
    commits: [row],
  }

  /**
   * Require the first file of the first revision.
   * @param report - Restored history.
   * @returns File change.
   * @throws When the history has no file.
   */
  function firstFile(report: Report) {
    const file = report.commits[0]?.files[0]
    assertFixture(file, 'Missing file')
    return file
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('encodeSnapshot', () => {
    it('should round-trip small snapshots without chunking', () => {
      expect(JSON.parse(encodeSnapshot(base))).toEqual(base)
      const portfolio = { generated: 'now', repositories: [] }
      expect(JSON.parse(encodeSnapshot(portfolio))).toEqual(portfolio)
    })
  })

  describe('readHistory', () => {
    it('should load ordered batches of 100 commits, detect gaps and reject truncated data', async () => {
      const report = {
        ...base,
        commits: Array.from({ length: 503 }, (_, i) => ({
          ...row,
          id: String(i),
        })),
      }
      const [header, ...parts] = encodeSnapshot(report).split(delimiter)
      assertFixture(header)
      const raw: unknown = JSON.parse(header)
      expect(parts).toHaveLength(6)
      const progress = vi.fn()
      const restored = await readHistory(raw, parts, progress)
      expect(restored).toEqual(reportSchema.parse(report))
      expect(progress.mock.calls).toEqual(
        [100, 200, 300, 400, 500, 503].map((n) => [n, 503]),
      )
      expect(parts.join('')).not.toContain('</script>')
      await expect(readHistory(raw, parts.slice(1))).rejects.toThrow('offset')
      await expect(readHistory(raw, parts.slice(0, 3))).rejects.toThrow(
        'Incomplete',
      )
      await expect(readHistory(raw, ['bad json'])).rejects.toThrow()
    })
  })

  describe('fileReader', () => {
    it('should isolate giant revisions and defer decoding until a long hunk list is opened', async () => {
      const file = row.files[0]
      assertFixture(file)
      const ranges = Array.from({ length: 1001 }, (_, i) => ({
        added: i,
        deleted: 0,
        oldStart: 0,
        newStart: i,
      }))
      const long = { ...file, ranges }
      const large = { ...row, files: Array.from({ length: 1001 }, () => file) }
      const report = {
        ...base,
        commits: [{ ...row, files: [long] }, large, row],
      }
      const [header, ...parts] = encodeSnapshot(report).split(delimiter)
      assertFixture(header)
      expect(parts).toHaveLength(3)
      const raw: unknown = JSON.parse(header)
      const first = firstFile(await readHistory(raw, parts))
      expect(first.ranges).toEqual(ranges)
      expect(first.ranges).toBe(first.ranges)
      const corrupt = await readHistory(
        raw,
        parts.map((p) => p.replace('newStart', 'wrong')),
      )
      const deferred = firstFile(corrupt)
      const transfer = structuredClone(packed(deferred))
      expect(typeof transfer.ranges).toBe('string')
      const read = fileReader()
      expect(read(packed(first)).ranges).toEqual(ranges)
      expect(packed(file)).toBe(file)
      expect(() => read(transfer).ranges).toThrow()
      expect(() => deferred.ranges).toThrow()
      expect(encodeSnapshot({ ...base, commits: [large] })).toContain(delimiter)
    })
  })
})
