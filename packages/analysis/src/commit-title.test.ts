/** @file Test fitting conventional commit titles into 72 units. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fitTitle } from './commit-title.js'

describe('commit-title.ts', () => {
  const heading = 'feat(core): '

  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('fitTitle', () => {
    it.each([
      ['a short title unchanged', 'add parser', 'feat(core): add parser'],
      [
        'the last words after a word boundary',
        'add a streaming parser that keeps line ranges for every changed file in large patches',
        'feat(core): add a streaming parser that keeps line … in large patches',
      ],
      [
        'an unbroken description at 72 units',
        'x'.repeat(80),
        'feat(core): ' + 'x'.repeat(59) + '…',
      ],
      [
        'a description without a suffix word',
        'a'.repeat(70) + ' b',
        'feat(core): ' + 'a'.repeat(59) + '…',
      ],
      [
        'a cut surrogate pair whole',
        'y'.repeat(58) + '\u{1F600}' + 'z'.repeat(20),
        'feat(core): ' + 'y'.repeat(58) + '…',
      ],
    ])('should keep %s', (_, description, expected) => {
      const title = fitTitle(heading, description)
      expect(title).toBe(expected)
      expect(title.length).toBeLessThanOrEqual(72)
    })
  })
})
