/** @file Share one reduction, one finding and one measurement across the review evidence tests. */

import type { Reduction, ReviewItem } from '@commit-fit/reporting'

/** A function that fell from 20 to 8 while its file fell by the same amount. */
export const reduction: Reduction = {
  id: 'abc',
  path: 'src/app.ts',
  symbol: 'run',
  before: 20,
  after: 8,
  delta: -12,
  fileDelta: -12,
}

/** An elevated, unmeasured complexity finding seen once. */
export const finding: ReviewItem = {
  id: 'abc',
  rule: 'Complexity increase',
  detail: 'Check the hardest path.',
  reason: 'Complexity grew.',
  priority: 'Elevated',
  severity: 'medium',
  occurrences: 1,
}

/** A measured rise from 5 to 16 in one file, to attach to a finding. */
export const measured = {
  basis: 'measurement' as const,
  path: 'src/app.ts',
  before: 5,
  after: 16,
}
