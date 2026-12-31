/** @file Test the shared treemap frame. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { treemapFrame } from './treemap-frame.js'

describe('treemap-frame.ts', () => {
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('treemapFrame', () => {
    it('should fill its host and leave navigation to the dashboard', () => {
      const { left, right, top, bottom, itemStyle, ...behavior } = treemapFrame

      expect([left, right, top, bottom]).toEqual([0, 0, 0, 0])
      expect(itemStyle).toEqual({
        borderColor: '#fff',
        borderWidth: 0,
        gapWidth: 3,
      })
      expect(behavior).toEqual({
        breadcrumb: { show: false },
        nodeClick: false,
        roam: false,
        type: 'treemap',
        visibleMin: 0,
      })
    })
  })
})
