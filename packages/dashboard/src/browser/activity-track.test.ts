// @vitest-environment jsdom
/** @file Test timeline slider and histogram synchronization. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { analyze } from '@commit-fit/analysis'
import { qualitySeries } from '@commit-fit/reporting'
import { activityTrack } from './activity-track.js'
import { ok as assertFixture } from 'node:assert/strict'

describe('activity-track.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('activityTrack', () => {
    it('should bound the number of bars while preserving every date and exact counts', () => {
      const el = document.createElement('div')
      const track = activityTrack(el)
      const rows = Array.from({ length: 1000 }, (_, i) =>
        analyze({
          id: String(i),
          name: 'a',
          email: 'a',
          parents: [],
          date: new Date(86400000 * i).toISOString(),
          subject: 'test',
          message: '',
          diff: '',
          files: [],
        }),
      )
      const row = rows[0]
      assertFixture(row)
      const series = qualitySeries([row, ...rows], 'Corrective changes', 3, 10)
      track.draw([])
      track.draw(series)
      expect(el.querySelectorAll('i')).toHaveLength(96)
      expect(track.slider.max).toBe('999')
      const first = series[0]
      const last = series.at(-1)
      assertFixture(!(!first || !last))
      track.show(0, first)
      expect(el.textContent).toContain('2 commits')
      track.show(999, last)
      expect(
        el.querySelector('i:last-child')?.classList.contains('current'),
      ).toBe(true)
      track.draw([first])
      track.show(0, first)
      expect(el.textContent).not.toContain('bars group')
    })
  })
})
