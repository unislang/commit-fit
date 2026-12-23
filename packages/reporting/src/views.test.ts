/** @file Test default report views. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { viewSchema } from '@commit-fit/domain'
import { views, labels } from './views.js'

describe('views.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('views', () => {
    it('should assign labeled panels to each built-in view', () => {
      expect(views).toHaveLength(6)
      for (const view of views)
        for (const key of viewSchema.parse(view).panels)
          expect(labels[key][0]).toBeTruthy()
    })
  })
})
