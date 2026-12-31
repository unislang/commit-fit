/** @file Test the shared treemap frame. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { treemapFrame } from './treemap-frame.js'

describe('treemap-frame.ts', () => {
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('treemapFrame', () => {
    it('should fill its host and leave navigation to the dashboard', () => {
      expect(treemapFrame).toEqual({
        type: 'treemap',
        left: 0,
        right: 0,
        top: 0,
        bottom: 0,
        roam: false,
        nodeClick: false,
        breadcrumb: { show: false },
        visibleMin: 0,
        itemStyle: { gapWidth: 3, borderWidth: 0, borderColor: '#fff' },
      })
    })
  })
})
