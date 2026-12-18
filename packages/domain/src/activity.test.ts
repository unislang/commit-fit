/** @file Test activity windows and invalid timestamps. */

import { expect, test } from 'vitest'
import { summarizeActivity } from './activity.js'
test('committer dates, absolute time and window boundaries drive activity', () => {
  const result = summarizeActivity(
    [
      { date: '2024-01-01', committedAt: '2025-03-14T23:00:00-01:00' },
      { date: '2025-03-09' },
      { date: '2025-03-02' },
      { date: '2025-03-08' },
      { date: '2025-03-17' },
      { date: 'invalid' },
    ],
    '2025-03-16',
    7,
    true,
  )
  expect(result).toEqual({
    latestAt: '2025-03-15T00:00:00.000Z',
    daysSince: 1,
    windowDays: 7,
    recent: 1,
    previous: 2,
    excluded: 2,
    limited: true,
  })
})
test('unknown timestamps have no age and old history can be quiet', () => {
  expect(summarizeActivity([], 'now')).toMatchObject({
    daysSince: null,
    latestAt: null,
  })
  expect(
    summarizeActivity([{ date: '2023-01-01' }], '2024-01-01'),
  ).toMatchObject({ daysSince: 365, recent: 0, previous: 0 })
})
