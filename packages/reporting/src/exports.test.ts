/** @file Verify reversible CSV quoting, evidence scope and spreadsheet-safe text. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { findingsCsv, fileEvidenceCsv } from './exports.js'

describe('exports.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('fileEvidenceCsv', () => {
    it('should separate direct paths from association and leaves missing cells blank', () => {
      expect(fileEvidenceCsv([])).toBe(
        '\uFEFFpath,touches,direct,associated_only\r\n',
      )
      const row = { label: ' =SUM(2,3)', value: 2, ids: ['a', 'b'], detail: '' }
      expect(
        fileEvidenceCsv([
          row,
          {
            ...row,
            label: 'x,"y"',
            fileEvidence: { direct: 0, associatedOnly: 2 },
          },
        ]),
      ).toContain(`"' =SUM(2,3)",2,,\r\n"x,""y""",2,0,2\r\n`)
    })
  })

  describe('findingsCsv', () => {
    it('should preserve score changes, multiline evidence and literal formula text', () => {
      const item = {
        id: 'id',
        priority: 'Review' as const,
        severity: 'medium' as const,
        rule: 'size',
        occurrences: 2,
        detail: 'new\nline',
        reason: '@example',
      }
      const csv = findingsCsv([
        item,
        {
          ...item,
          location: {
            basis: 'measurement',
            path: '\tbad',
            symbol: 'run',
            line: 4,
            before: 0,
            after: 8,
          },
          later: { id: 'b', after: 0 },
        },
      ])
      expect(csv).toContain(`"size",,,,,,2,,,"new\nline","'@example"`)
      expect(csv).toContain(`"'\tbad",4,"run",0,8,2,"b",0`)
    })
  })
})
