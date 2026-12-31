// @vitest-environment jsdom
/** @file Check grade summaries, critical links, evidence gaps and safe disclosure. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { repositoryGrade } from '@commit-fit/reporting'
import { showGrade } from './grade.js'

describe('grade.ts', () => {
  const base = repositoryGrade({
    commits: [],
    head: 'id',
    generated: 'bad',
    repo: 'sample',
    provider: 'offline',
    profiles: [],
  })

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('showGrade', () => {
    it('should explain missing and limited histories without implying success', () => {
      const root = document.createElement('section')
      const open = vi.fn()
      showGrade(root, base, open)
      expect(root.textContent).toContain('No eligible changes')
      expect(root.querySelector('button')).toBeNull()
      for (const [incomplete, message] of [
        [true, 'Limited history'],
        [false, 'insufficient data'],
      ] as const) {
        root.replaceChildren()
        showGrade(
          root,
          { ...base, current: { ...base.current, incomplete, changes: 5 } },
          open,
        )
        expect(root.textContent).toContain(message)
      }
    })
    it('should show the measured population, trend, exact concerns and critical override', () => {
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
      const chips = [...root.querySelectorAll('summary .grade-areas > span')]
      expect(chips.map((chip) => chip.getAttribute('data-grade'))).toEqual([
        'D',
        'Unrated',
        'Unrated',
        'Unrated',
        'Unrated',
      ])
      expect(chips.map((chip) => chip.textContent)).toEqual([
        'DChange safety',
        '—Verification',
        '—Maintainability',
        '—Security controls',
        '—Documentation',
      ])
      root.querySelector('button')?.click()
      expect(open).toHaveBeenCalledExactlyOnceWith('Change safety concerns', [
        'y',
      ])
      root.replaceChildren()
      showGrade(
        root,
        { ...base, current: { ...current, grade: 'F', critical: ['x'] } },
        open,
      )
      root.querySelector('button')?.click()
      expect(open).toHaveBeenCalledTimes(2)
      expect(open).toHaveBeenCalledWith('Confirmed critical changes', ['x'])
      expect(root.textContent).toContain('Critical failure')
    })
  })
})
