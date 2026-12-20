// @vitest-environment jsdom
/** @file Check grade summaries, critical links, evidence gaps and safe disclosure. */
import { expect, test, vi } from 'vitest'
import { repositoryGrade } from '@commit-fit/reporting'
import { showGrade } from './grade.js'
const base = repositoryGrade({
  commits: [],
  head: 'id',
  generated: 'bad',
  repo: 'sample',
  provider: 'offline',
  profiles: [],
})
test('explains missing and limited histories without implying success', () => {
  const root = document.createElement('section')
  const open = vi.fn()
  showGrade(root, base, open)
  expect(root.textContent).toContain('No eligible changes')
  expect(root.querySelector('button')).toBeNull()
  for (const incomplete of [true, false]) {
    root.replaceChildren()
    showGrade(
      root,
      { ...base, current: { ...base.current, incomplete, changes: 5 } },
      open,
    )
    expect(root.textContent).toContain(
      incomplete ? 'Limited history' : 'insufficient data',
    )
  }
})
test('shows the measured population, trend, exact concerns and critical override', () => {
  const root = document.createElement('section')
  const open = vi.fn()
  const area = {
    ...base.current.areas.safety,
    measured: ['x', 'y'],
    possible: 2,
    flagged: ['y'],
    grade: 'D' as const,
    rate: 50,
  }
  const current = {
    ...base.current,
    changes: 2,
    grade: 'D' as const,
    areas: { ...base.current.areas, safety: area },
  }
  showGrade(
    root,
    {
      ...base,
      current,
      previous: { ...current, grade: 'B' },
      movement: 'Declined',
    },
    open,
  )
  expect(root.textContent).toContain('Declined from B')
  expect(root.textContent).toContain('1 / 2 defect signals')
  root.querySelector('button')?.click()
  expect(open).toHaveBeenCalledWith('Change safety concerns', ['y'])
  root.replaceChildren()
  showGrade(
    root,
    { ...base, current: { ...current, grade: 'F', critical: ['x'] } },
    open,
  )
  root.querySelector('button')?.click()
  expect(open).toHaveBeenCalledWith('Confirmed critical changes', ['x'])
  expect(root.textContent).toContain('Critical failure')
})
