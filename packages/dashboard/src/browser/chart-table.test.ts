// @vitest-environment jsdom
/** @file Test accessible chart alternatives. */

import { expect, test, vi } from 'vitest'
import { chartTable } from './chart-table.js'
test('chart data is available and actionable without a pointer', () => {
  const toggle = document.createElement('button'),
    area = document.createElement('div'),
    plot = document.createElement('div')
  const select = vi.fn()
  const load = chartTable(
    { toggle, tableArea: area, plot },
    'Files',
    ['Range', 'Commits'],
    select,
  )
  load([[], ['25+', '5']])
  toggle.click()
  expect(plot.hidden).toBe(true)
  expect(area.textContent).toContain('25+5')
  area.querySelector('button')?.click()
  expect(select).toHaveBeenCalledWith('25+')
  load([])
  expect(area.textContent).toContain('No matching')
  toggle.click()
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
})
