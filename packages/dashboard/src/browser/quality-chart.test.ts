/** @file Test quality chart series and coverage gaps. */

import { test, expect } from 'vitest'
import { qualityOptions } from './quality-chart.js'
import type { Period } from '@commit-fit/reporting'
test('renders measured ranges, rates and a zoom window around the inspection month', () => {
  const row: Period = {
    date: '2025-02',
    eligible: 1,
    rows: [],
    selected: [],
    open: 0,
    low: -1,
    high: 4,
    close: 3,
    average: null,
    increases: 4,
    decreases: 1,
    reversal: 1,
  }
  const chart = qualityOptions(
    [...Array.from({ length: 14 }, () => row), { ...row, close: null }],
    true,
    3,
    14,
    'month',
  )
  expect(chart.dataZoom).toMatchObject([{ startValue: 1, endValue: 14 }])
  expect(chart.series).toHaveLength(4)
  expect(qualityOptions([row], false, 6, 0, 'month').dataZoom).toEqual([])
})
