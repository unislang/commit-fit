// @vitest-environment jsdom
/** @file Verify that each comparison row, evidence filter and correction opens the right data. */
import { test, expect, vi } from 'vitest'
import { defaults, type Commit, type Report } from '@commit-fit/domain'
import { contributionPanel } from './contribution-panel.js'

const file = {
  path: 'lib.ts',
  role: 'source' as const,
  area: 'Product',
  folder: '.',
  ranges: [],
  added: 1,
  deleted: 0,
  binary: false,
}
const base: Commit = {
  id: 'a',
  author: 'alice',
  name: 'Alice',
  email: '',
  parents: ['p'],
  date: '2024-01-01',
  type: 'feat',
  title: '',
  subject: '',
  feature: '',
  scope: '',
  summary: '',
  links: [],
  findings: [],
  reviewed: 'rules',
  files: [file],
  added: 1,
  deleted: 0,
}
const commits = [
  {
    ...base,
    files: [file, { ...file, role: 'test' as const, path: 'check.ts' }],
  },
  { ...base, id: 'b' },
  { ...base, id: 'c', author: 'bob', name: '' },
  { ...base, id: 'd', author: 'bob', name: '' },
]
const report: Report = {
  repo: 'local',
  generated: '',
  head: 'end',
  provider: 'local',
  reporting: {
    ...defaults.reporting,
    contributors: { minimumChanges: 2, followupDays: 30, excludeAuthors: [] },
  },
  profiles: [
    {
      author: 'alice',
      name: 'Alice',
      count: 2,
      churn: 9,
      review: false,
      patterns: {},
      signals: [{ id: 'a', source: 'end', kind: 'fix', date: '2024-01-10' }],
    },
  ],
  commits: [
    ...commits,
    { ...base, id: 'end', date: '2024-01-10' },
    { ...base, id: 'tip', date: '2024-03-02' },
  ],
}
test('compares filtered changes and opens both sides of each attributed follow-up', () => {
  const root = document.createElement('div')
  const open = vi.fn()
  const draw = contributionPanel(root, { ...report, head: 'tip' }, open)
  draw(commits)
  expect(root.textContent).toContain('#1 · Alice')
  expect(root.textContent).toContain('#2 · bob')
  expect(root.querySelector<HTMLElement>('.chosen i')?.style.width).toBe('50%')
  const select = root.querySelector('select')
  if (!select) throw Error()
  select.value = 'followups'
  select.dispatchEvent(new Event('change'))
  const row = root.querySelector('details')
  if (!row) throw Error()
  row.dispatchEvent(new Event('toggle'))
  row.open = true
  row.dispatchEvent(new Event('toggle'))
  row.dispatchEvent(new Event('toggle'))
  expect(row.querySelectorAll('.contribution-example')).toHaveLength(0)
  row.querySelector<HTMLButtonElement>('.evidence-open')?.click()
  expect(row.querySelectorAll('.contribution-example')).toHaveLength(2)
  expect(row.querySelector('.contribution-more .chosen')).toBeNull()
  expect(row.querySelector('.contribution-more')?.textContent).toContain(
    'Test additions',
  )
  expect(Array.from(row.querySelectorAll('dd'), (n) => n.textContent)).toEqual([
    '2',
    '1',
    '0',
  ])
  const group = row.querySelector('select')
  if (!group) throw Error()
  group.selectedIndex = 1
  group.dispatchEvent(new Event('change'))
  for (const button of row.querySelectorAll('.contribution-example button'))
    if (button instanceof HTMLButtonElement) button.click()
  expect(open.mock.calls).toEqual([['a'], ['end']])
  group.selectedIndex = 2
  group.dispatchEvent(new Event('change'))
  expect(row.textContent).toContain('No explicit link')
  expect(row.querySelectorAll('.contribution-example')).toHaveLength(1)
  draw([base])
  expect(root.textContent).toContain('Small sample')
  expect(root.textContent).not.toContain('bob')
  expect(select.value).toBe('followups')
})
test('handles missing observations and empty evidence groups without stale ranks', () => {
  const root = document.createElement('div')
  const draw = contributionPanel(root, report, vi.fn())
  draw([])
  expect(root.textContent).toContain('No individual changes')
  draw([base])
  const select = root.querySelector('select')
  if (!select) throw Error()
  for (const key of ['gains', 'invalid']) {
    select.value = key
    select.dispatchEvent(new Event('change'))
    const row = root.querySelector('details')
    if (!row) throw Error()
    row.open = true
    row.dispatchEvent(new Event('toggle'))
    if (key === 'gains')
      expect(row.textContent).toContain('No eligible observations')
    else {
      const choice = row.querySelector('select')
      if (!choice) throw Error()
      choice.selectedIndex = 1
      choice.dispatchEvent(new Event('change'))
      expect(row.textContent).toContain('No changes in this group')
    }
  }
})
