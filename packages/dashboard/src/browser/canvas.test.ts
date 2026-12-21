// @vitest-environment jsdom
/** @file Test activity shading and canvas alignment. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { paint, shade } from './canvas.js'

describe('canvas.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('paint', () => {
    it('should paint measured cells at device resolution and leaves HTML usable without a context', () => {
      const canvas = document.createElement('canvas')
      const cell = document.createElement('button')
      const roundRect = vi.fn()
      const ctx = {
        scale: vi.fn(),
        roundRect,
        beginPath: vi.fn(),
        fill: vi.fn(),
      }
      const context = vi.fn().mockReturnValueOnce(null).mockReturnValue(ctx)
      Object.defineProperty(canvas, 'getContext', { value: context })
      paint(canvas, [])
      canvas.getBoundingClientRect = () => new DOMRect(10, 10, 100, 100)
      cell.getBoundingClientRect = () => new DOMRect(12, 14, 30, 40)
      paint(canvas, [])
      expect(canvas.className).toBe('')
      paint(canvas, [cell])
      expect(roundRect).toHaveBeenCalledExactlyOnceWith(2, 4, 30, 40, 5)
      expect(canvas.className).toBe('painted')
      expect(shade(0, 0)).toBe(0)
      expect(shade(9, 9)).toBe(5)
    })
  })
})
