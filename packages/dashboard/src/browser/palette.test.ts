/** @file Test dashboard palette contrast. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { colors, heat } from './palette.js'

describe('palette.ts', () => {
  /**
   * Compute relative luminance for contrast assertions.
   * @param hex - Hex color.
   * @returns Linear relative luminance.
   */
  function luminance(hex: string) {
    /**
     * Decode one color component.
     * @param i - Character offset.
     * @returns Linear channel intensity.
     */
    const channel = (i: number) => {
      const n = parseInt(hex.slice(i, i + 2), 16) / 255
      return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4
    }
    return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('heat', () => {
    it('should maintain 4.5 to 1 contrast on map labels', () => {
      const backgrounds = heat.map((_, index) =>
        index < 3 ? colors.ink : '#ffffff',
      )
      for (const [i, fill] of heat.entries()) {
        const a = luminance(fill),
          b = luminance(String(backgrounds[i]))
        expect(
          (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
        ).toBeGreaterThanOrEqual(4.5)
      }
    })
  })
})
