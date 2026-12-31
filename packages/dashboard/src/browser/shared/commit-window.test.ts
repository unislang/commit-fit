/** @file Exercise direct and adjacent transitions over complete and partial pages. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { commitWindow, type WindowBounds } from './commit-window.js'

describe('commit-window.ts', () => {
  /** One page transition together with the coordinates that produced it. */
  interface Step {
    readonly offset: number
    readonly total: number
    readonly size: number
    readonly state: ReturnType<typeof commitWindow>
  }

  /**
   * List the page offsets visited forwards, backwards and in direct jumps.
   * @param total - Selection length.
   * @param size - Page size.
   * @returns Offsets in visiting order.
   */
  function offsets(total: number, size: number) {
    const pages = Array.from(
      { length: Math.max(1, Math.ceil(total / size)) },
      (_, i) => i * size,
    )
    return [
      ...pages,
      ...pages.toReversed(),
      ...pages.filter((_, i) => i % 3 === 0),
    ]
  }

  /**
   * Walk every visited offset, feeding each window into the next transition.
   * @param total - Selection length.
   * @param size - Page size.
   * @returns Every transition in visiting order.
   */
  function walk(total: number, size: number): Step[] {
    let previous: WindowBounds = { start: 0, end: 0 }
    return offsets(total, size).map((offset) => {
      const state = commitWindow(previous, offset, total, size)
      previous = state
      return { offset, total, size, state }
    })
  }

  /**
   * Test that a window contains its page and stays inside the selection.
   * @param step - Transition under test.
   * @returns Whether every bound holds.
   */
  function bounded(step: Step) {
    const state = step.state
    return [
      state.start >= 0,
      state.start <= step.offset,
      state.end >= state.limit,
      state.end <= step.total,
      state.end - state.start <= step.size * 2,
    ].every(Boolean)
  }

  const histories = [1, 3, 50].flatMap((size) =>
    [0, 1, 2, 5, 51, 150, 201].map((total) => [total, size] as const),
  )

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('commitWindow', () => {
    it.each(histories)(
      'should keep neighboring pages within the window bounds for %i commits in pages of %i',
      (total, size) => {
        const steps = walk(total, size)

        expect(steps.length).toBeGreaterThan(0)
        expect(steps.filter((step) => !bounded(step))).toEqual([])
      },
    )

    it('should prepend, append and replace across the visited pages', () => {
      const modes = histories.flatMap(([total, size]) =>
        walk(total, size).map((step) => step.state.mode),
      )

      expect([...new Set(modes)].sort()).toEqual([
        'append',
        'prepend',
        'replace',
      ])
    })

    it.each([
      [1, 10, 2],
      [5, 5, 1],
      [0, 1, 0],
      [0, -1, 1],
      [-1, 2, 1],
      [NaN, 1, 1],
    ] as const)(
      'should reject offset %d of %d commits in pages of %d',
      (offset, total, size) => {
        expect(() =>
          commitWindow({ start: 0, end: 0 }, offset, total, size),
        ).toThrow(RangeError)
      },
    )
  })
})
