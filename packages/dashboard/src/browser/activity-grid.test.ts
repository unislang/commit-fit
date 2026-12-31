// @vitest-environment jsdom
/** @file Check grid drill-down, missing months and roving focus. */
import { describe, it, beforeEach, afterEach, vi, expect } from 'vitest'
import { analyze } from '@commit-fit/analysis'
import { ok as assertFixture } from 'node:assert/strict'
import { drawGrid, monthlyBuckets, syncSelection } from './activity-grid.js'

describe('activity-grid.ts', () => {
  const commit = analyze({
    id: 'a',
    name: 'a',
    email: 'a',
    subject: 'test',
    parents: [],
    message: '',
    diff: '',
    files: [],
    date: 'invalid',
  })
  const item = { label: 'private <name>', rows: [commit] }
  const months = ['invalid', '2026-05']
  const select = vi.fn()
  const layout = {
    months,
    select,
    value: vi.fn(() => 1),
    maximum: 1,
    relative: true,
    group: 'Author',
    metric: 'Commits',
  }
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)
  describe('monthlyBuckets', () => {
    it('should preserve empty months without creating a baseline from invalid dates', () => {
      const row = monthlyBuckets(item, months, 'Commits')
      expect(row.series).toEqual([[commit], []])
      expect([...row.contexts].map(([month, c]) => [month, c.band])).toEqual([
        ['invalid', 'sparse'],
      ])
    })
  })
  describe('drawGrid', () => {
    it('should omit contextual hints when a baseline is unavailable', () => {
      const row = monthlyBuckets(item, months, 'Commits')
      const cells = drawGrid(
        document.createElement('table'),
        [{ ...row, contexts: new Map() }],
        layout,
      )
      const [cell] = cells
      assertFixture(cell)
      expect(cell.title).toBe('private <name> · invalid')
      cell.click()
      expect(select).toHaveBeenCalledExactlyOnceWith({
        label: cell.title,
        rows: [commit],
        context: undefined,
      })
    })
    it('should render a dash for an empty month and preserve exact names on selection', () => {
      const table = document.createElement('table')
      const cells = drawGrid(
        table,
        [monthlyBuckets(item, months, 'Commits')],
        layout,
      )
      expect(cells).toHaveLength(1)
      expect(table.querySelector('td:last-child')?.textContent).toBe('–')
      table.querySelector<HTMLButtonElement>('tbody button')?.click()
      expect(select).toHaveBeenCalledExactlyOnceWith(item)
    })
  })
  describe('syncSelection', () => {
    it('should leave exactly one focus target and tolerate detached buttons', () => {
      const table = document.createElement('table')
      table.innerHTML =
        '<tbody><tr><td><button data-label="a"></button></td></tr></tbody>'
      syncSelection(table, 'unknown')
      const button = table.querySelector('button')
      assertFixture(button)
      expect(button.tabIndex).toBe(0)
      button.remove()
      expect(
        button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home' })),
      ).toBe(true)
    })
  })
})
