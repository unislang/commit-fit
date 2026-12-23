// @vitest-environment jsdom
/** @file Test portfolio failure and omission summaries. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { portfolioCoverage } from './portfolio-coverage.js'

describe('portfolio-coverage.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('portfolioCoverage', () => {
    it('should keep access failures and stale links separate from current counts', () => {
      const root = document.createElement('section')
      const panel = portfolioCoverage(root, {
        generated: 'now',
        repositories: [],
        inventoryDate: 'previous',
        gaps: ['ops'],
        skipped: [{ owner: 'lab', name: 'next', reason: 'fork' }],
        failures: [
          {
            owner: 'lab',
            name: 'service',
            stage: 'analysis',
            previous: {
              generated: 'yesterday',
              head: 'abc',
              key: 'a'.repeat(32),
            },
          },
          { owner: 'ops', name: 'other', stage: 'identity' },
        ],
      })
      panel.render('')
      expect(root.textContent).toContain(
        '0 current · 1 stale · 1 unavailable · 1 skipped',
      )
      expect(root.querySelector('a')?.href).toContain('index.html#health')
      panel.render('ops')
      expect(root.textContent).toContain('Inventory unavailable for ops')
      expect(root.querySelector('a')).toBeNull()
      panel.render('none')
      expect(root.querySelector('details')).toBeNull()
    })
  })
})
