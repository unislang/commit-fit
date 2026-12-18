/** @file Test monthly activity grouping. */

import { test, expect } from 'vitest'
import { activityMap, associations, totals } from './activity-map.js'
import { analyze } from '@commit-fit/analysis'
test('deduplicates within each group and respects measures and linked records', () => {
  const base = analyze({
    id: 'one',
    subject: 'feat: work',
    name: 'Alex',
    email: 'a',
    date: '2025-02-02',
    parents: [],
    message: '',
    files: [],
    diff: '',
  })
  const rows = [
    {
      ...base,
      added: 2,
      deleted: 3,
      tags: ['x', 'x'],
      findings: [{ rule: 'a', severity: 'medium' as const, detail: '' }],
    },
    {
      ...base,
      id: 'two',
      date: '2025-01-01',
      type: 'fix' as const,
      tags: ['y'],
    },
  ]
  const e = {
    commit: 'one',
    kind: 'incident' as const,
    source: 's',
    label: 'a',
    status: '',
    date: '',
  }
  const task = {
    id: 'task',
    commits: ['one'],
    oracle: 'docker' as const,
    trials: [],
    summary: [],
  }
  const labels = associations({
    repo: 'x',
    head: 'h',
    generated: '',
    provider: '',
    profiles: [],
    commits: rows,
    evidence: [e, e],
    experiments: [
      {
        pr: 'pr',
        head: '',
        base: '',
        provider: '',
        model: '',
        generated: '',
        baselineHash: '',
        candidateHash: '',
        results: [task, task],
      },
    ],
  })
  /**
   * Build a grouped activity fixture.
   * @param g - Grouping label.
   * @param m - Measure label.
   * @returns Ranked activity cells.
   */
  const map = (g: string, m = 'Commits') => activityMap(rows, g, m, labels)
  expect(map('Tag', 'Lines changed').ranked.map((g) => g.total)).toEqual([5, 0])
  expect(map('Tag').months).toEqual(['2025-01', '2025-02'])
  expect(map('Finding', 'Flagged commits').ranked[0]?.label).toBe('a')
  expect(map('Author', 'Corrective commits').ranked[0]?.rows).toHaveLength(1)
  for (const g of ['Evidence', 'Replay task'])
    expect(map(g).ranked[0]?.total).toBe(1)
  expect(totals(rows)).toEqual([2, 1, 5, 1])
})
