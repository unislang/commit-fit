/** @file Test the description and parameters a JSDoc block leaves undocumented. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { declaredGaps } from './jsdoc-gaps.js'

describe('jsdoc-gaps.ts', () => {
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('declaredGaps', () => {
    it.each([
      ['no text', '', ['a'], ['description', '@param a']],
      ['text that opens with a tag', '@param a - A.', ['a'], ['description']],
      ['a described function', 'Run.', [], []],
      ['a documented parameter', 'Run.\n@param a - A.', ['a'], []],
      [
        'undocumented parameters in order',
        'Run.\n@param b - B.',
        ['c', 'b', 'a'],
        ['@param c', '@param a'],
      ],
      ['a destructured parameter', 'Run.', [undefined, 'a'], ['@param a']],
      [
        'typed, optional and rest parameters',
        'Run.\n@param {string} a\n@param [b] - B.\n@param ...$c - C.',
        ['a', 'b', '$c', 'd'],
        ['@param d'],
      ],
      [
        'a tag that only starts like one',
        'Run. @parameter a',
        ['a'],
        ['@param a'],
      ],
    ] as const)('should list the gaps of %s', (_, text, names, expected) => {
      const nameOf = vi.fn((name: string | undefined) => name)
      expect(declaredGaps(text, names, nameOf)).toEqual(expected)
      expect(nameOf).toHaveBeenCalledTimes(names.length)
    })
  })
})
