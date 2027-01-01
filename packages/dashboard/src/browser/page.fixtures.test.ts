// @vitest-environment jsdom
/** @file Test the demo report address and the in-page readers shared by the Playwright scenarios. */

import { describe, expect, it, vi } from 'vitest'
import { cellText, demo, fitsWidth } from './page.fixtures.js'

describe('page.fixtures.ts', () => {
  describe('demo', () => {
    it('should address the generated demo report as a local file', () => {
      expect(demo).toMatch(/^file:\/\/\/.+\/examples\/demo\.html$/)
    })
  })

  describe('fitsWidth', () => {
    it.each([
      [1024, true],
      [1025, false],
    ] as const)(
      'should report a %i pixel body in a 1024 pixel viewport as %s',
      (width, expected) => {
        expect(window.innerWidth).toBe(1024)
        vi.spyOn(document.body, 'scrollWidth', 'get').mockReturnValue(width)

        expect(fitsWidth()).toBe(expected)
      },
    )
  })

  describe('cellText', () => {
    it('should read the chosen cells of each row in document order', () => {
      const table = document.createElement('table')
      table.innerHTML =
        '<tr><th>2025-01</th><td>3</td><td>1</td></tr>' +
        '<tr><th>2025-02</th><td>5</td><td></td></tr>'
      const rows = [...table.querySelectorAll('tr')]

      expect(cellText(rows, 'td')).toEqual([
        ['3', '1'],
        ['5', ''],
      ])
      expect(cellText(rows, 'th,td')).toEqual([
        ['2025-01', '3', '1'],
        ['2025-02', '5', ''],
      ])
    })

    it('should return no rows for an empty table', () => {
      expect(cellText([], 'td')).toEqual([])
    })
  })
})
