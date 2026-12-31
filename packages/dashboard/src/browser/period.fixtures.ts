/** @file Share an unmeasured period across the time explorer tests. */

import type { Period } from '@commit-fit/reporting'

/** January 2025 with no revisions, no measured close and no movement. */
export const emptyPeriod: Period = {
  date: '2025-01',
  rows: [],
  selected: [],
  eligible: 0,
  open: 0,
  low: 0,
  high: 0,
  close: null,
  average: null,
  increases: 0,
  decreases: 0,
  reversal: 0,
}
