/** @file Test dashboard palette contrast. */

import { test, expect } from 'vitest'
import { colors, heat } from './palette.js'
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
test('map labels maintain at least 4.5 to 1 contrast across the scale', () => {
  for (const [i, fill] of heat.entries()) {
    const a = luminance(fill),
      b = luminance(i < 3 ? colors.ink : '#ffffff')
    expect(
      (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
    ).toBeGreaterThanOrEqual(4.5)
  }
})
