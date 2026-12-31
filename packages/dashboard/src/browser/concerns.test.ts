/** @file Test that every health concern is worded for the chooser, chart, map and method note. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { concernKeys } from '@commit-fit/reporting'
import { concernCopy } from './concerns.js'

describe('concerns.ts', () => {
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('concernCopy', () => {
    it('should word exactly the concerns the report measures', () => {
      expect(Object.keys(concernCopy)).toEqual([...concernKeys])
      expect(concernKeys.map((key) => concernCopy[key].label)).toEqual([
        'Complexity',
        'Review findings',
        'Corrective work',
        'Untested changes',
        'Change volume',
      ])
    })

    it('should give every concern each phrase the story shows', () => {
      const filled = concernKeys.map(
        (key) =>
          Object.values<string>({ ...concernCopy[key] }).filter((phrase) =>
            phrase.trim(),
          ).length,
      )

      expect(filled).toEqual([9, 9, 9, 9, 9])
    })

    it('should chart complexity as net change and every other concern as a count', () => {
      expect(concernCopy.complexity).toMatchObject({
        line: 'Net change so far',
        bars: 'Added and removed each period',
        peak: 'Largest increase',
      })
      expect(concernKeys.slice(1).map((key) => concernCopy[key].line)).toEqual(
        Array(4).fill('Total so far'),
      )
    })
  })
})
