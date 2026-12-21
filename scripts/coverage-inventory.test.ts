/** @file Verify that coverage and colocation cannot silently drop source files. */
import { describe, it, beforeEach, afterEach, expect, vi } from 'vitest'
import { coverageInventory } from './coverage-inventory.js'

describe('coverage-inventory.ts', () => {
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)
  describe('coverageInventory', () => {
    it.each(['ts', 'mts', 'cts', 'tsx', 'js', 'jsx', 'mjs', 'cjs'])(
      'should require a sibling and an actual report entry for .%s',
      (extension) => {
        const file = `feature.${extension}`
        expect(() => coverageInventory([file])).toThrow(
          'Missing colocated test',
        )
        const checker = coverageInventory([file, 'feature.test.ts'])
        const files = vi
          .fn()
          .mockReturnValueOnce([])
          .mockReturnValueOnce([file])
        expect(() => {
          checker.onCoverage({ files })
        }).toThrow('Missing coverage')
        expect(() => {
          checker.onCoverage({ files })
        }).not.toThrow()
        expect(files).toHaveBeenCalledTimes(2)
        expect(files).toHaveBeenCalledWith()
      },
    )
    it('should skip only the two Vitest entry points, declarations and non-source files', () => {
      const files = vi.fn().mockReturnValue([])
      const checker = coverageInventory([
        'vitest.config.ts',
        'vitest.config.test.ts',
        'scripts/unit.setup.ts',
        'scripts/unit.setup.test.ts',
        'types.d.ts',
        'README.md',
      ])
      expect(() => {
        checker.onCoverage({ files })
      }).not.toThrow()
      expect(files).toHaveBeenCalledExactlyOnceWith()
    })
  })
  describe('onCoverage', () => {
    it.each([null, 'text', {}, { files: 3 }])(
      'should reject an invalid provider map %j',
      (input) => {
        expect(() => {
          coverageInventory([]).onCoverage(input)
        }).toThrow('Expected an Istanbul coverage map')
      },
    )
  })
})
