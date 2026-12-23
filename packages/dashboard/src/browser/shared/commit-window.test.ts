/** @file Exercise direct and adjacent transitions over complete and partial pages. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { commitWindow, type WindowBounds } from './commit-window.js'

describe('commit-window.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('commitWindow', () => {
    it('should keep neighboring pages within the window bounds', () => {
      const modes = new Set<string>()
      for (const size of [1, 3, 50]) {
        for (const total of [0, 1, 2, 5, 51, 150, 201]) {
          let previous: WindowBounds = { start: 0, end: 0 }
          const pages = Array.from(
            { length: Math.max(1, Math.ceil(total / size)) },
            (_, i) => i * size,
          )
          for (const offset of [
            ...pages,
            ...pages.toReversed(),
            ...pages.filter((_, i) => i % 3 === 0),
          ]) {
            const state = commitWindow(previous, offset, total, size)
            modes.add(state.mode)
            expect(
              state.start >= 0 &&
                state.start <= offset &&
                state.end >= state.limit &&
                state.end <= total &&
                state.end - state.start <= size * 2,
            ).toBe(true)
            previous = state
          }
        }
      }
      expect(modes.size).toBe(3)
      for (const input of [
        [1, 10, 2],
        [5, 5, 1],
        [0, 1, 0],
        [0, -1, 1],
        [-1, 2, 1],
        [NaN, 1, 1],
      ] as const)
        expect(() =>
          commitWindow({ start: 0, end: 0 }, input[0], input[1], input[2]),
        ).toThrow(RangeError)
    })
  })
})
