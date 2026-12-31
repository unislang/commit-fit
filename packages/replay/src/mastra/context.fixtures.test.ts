/** @file Test the minimal replay context fixture. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { defaults } from '@commit-fit/domain'
import { replayContext } from './context.fixtures.js'

describe('context.fixtures.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('replayContext', () => {
    it('should describe a local one-file task limited to two steps', () => {
      const context = replayContext()
      expect(Object.keys(context).sort()).toEqual([
        'guidance',
        'initial',
        'maxSteps',
        'options',
        'reference',
        'settings',
        'task',
      ])
      expect(context.task).toEqual({
        id: 'task',
        files: ['app'],
        context: [],
        prompt: 'fix',
      })
      expect(context.guidance).toEqual({ baseline: 'A', candidate: 'B' })
      expect(context.options).toEqual({ provider: 'local' })
      expect(context.settings).toBe(defaults)
      expect(context.maxSteps).toBe(2)
    })
    it('should give every caller its own empty snapshots', () => {
      const [one, two] = [replayContext(), replayContext()]
      expect([one.initial.size, one.reference.size]).toEqual([0, 0])
      expect(one.initial).not.toBe(two.initial)
      expect(one.reference).not.toBe(two.reference)
    })
  })
})
