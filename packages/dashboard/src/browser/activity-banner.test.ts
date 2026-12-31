// @vitest-environment jsdom
/** @file Test activity labels and sampling caveats. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { summarizeActivity } from '@commit-fit/domain'
import { analyze } from '@commit-fit/analysis'
import { showActivity } from './activity-banner.js'

describe('activity-banner.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('showActivity', () => {
    it('should convey snapshot age, activity and scope with sparse evidence', () => {
      const el = document.createElement('section')
      const report = {
        generated: '2025-04-15',
        provider: 'offline',
        head: 'a',
        repo: 'demo',
        commits: [],
        profiles: [],
      }
      showActivity(el, {
        ...report,
        activity: summarizeActivity(
          [{ date: 'bad' }, { date: 'future' }],
          report.generated,
        ),
      })
      expect(el.textContent).toContain('2 dates excluded')
      showActivity(el, report)
      expect(el.textContent).toContain('unknown')
      for (const [date, text] of [
        ['2025-04-15', 'under a day'],
        ['2025-04-14', '1 day ago'],
        ['2025-04-11', '4 days ago'],
      ] as const) {
        const activity = summarizeActivity(
          [{ date }, { date: 'bad' }],
          report.generated,
          1,
          true,
        )
        showActivity(el, { ...report, activity })
        expect(el.textContent).toContain(text)
        const times = [...el.querySelectorAll('time')]
        expect(times.map((time) => time.dateTime)).toEqual([activity.latestAt])
        expect(times.map((time) => time.textContent)).toEqual([date + ' UTC'])
        expect(el.querySelectorAll(':scope > [hidden]')).toHaveLength(0)
        expect(el.textContent).toContain('Limited scan')
        expect(el.textContent).toContain('1 date excluded')
      }
      showActivity(el, {
        ...report,
        activity: summarizeActivity([{ date: '2025-04-01' }], report.generated),
      })
      expect(el.textContent).toContain('1 commit in the last 30 days')
      expect(
        el.querySelectorAll(':scope > span:last-child[hidden]'),
      ).toHaveLength(1)
      const c = analyze({
        id: 'x',
        name: 'Dev',
        email: 'a',
        parents: ['y'],
        date: '2026-01-01',
        message: '',
        subject: '',
        files: [],
        diff: '',
      })
      showActivity(el, {
        ...report,
        commits: [{ ...c, diffUnavailable: 'shallow' }],
      })
      expect(el.textContent).toContain('Shallow history')
    })
  })
})
