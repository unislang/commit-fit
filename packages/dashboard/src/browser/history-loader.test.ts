// @vitest-environment jsdom
/** @file Check progressive loading, data release and incomplete history handling. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { loadHistory } from './history-loader.js'
import { analyze } from '@commit-fit/analysis'

describe('history-loader.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('loadHistory', () => {
    it('should yield to the browser, consumes data scripts, and refuses truncated histories', async () => {
      document.body.innerHTML = '<main></main>'
      const row = analyze({
        id: 'a',
        date: 'now',
        name: '',
        email: '',
        parents: [],
        subject: '',
        message: '',
        diff: '',
        files: [],
      })
      const header = {
        repo: 'example',
        head: 'a',
        provider: 'offline',
        generated: 'now',
        profiles: [],
        commits: [],
        history: { version: 1, count: 2 },
      }
      for (let i = 0; i < 2; i++) {
        const script = document.createElement('script')
        script.type = 'application/json'
        script.dataset.history = ''
        script.textContent = JSON.stringify({
          offset: i,
          rows: [{ ...row, id: String(i) }],
        })
        document.body.append(script)
      }
      vi.spyOn(performance, 'now').mockReturnValueOnce(0).mockReturnValue(24)
      const ready = vi.fn()
      const done = loadHistory(header, ready)
      expect(document.querySelector('main')?.hidden).toBe(true)
      expect(document.body.textContent).toContain('Opening 1 of 2')
      await done
      expect(document.querySelector('main')?.hidden).toBe(false)
      expect(document.querySelector('script')).toBeNull()
      expect(document.querySelector('[role="status"]')).toBeNull()
      expect(ready).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          commits: [
            { ...row, id: '0' },
            { ...row, id: '1' },
          ],
        }),
      )
      await loadHistory(header, ready)
      expect(ready).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          commits: [
            { ...row, id: '0' },
            { ...row, id: '1' },
          ],
        }),
      )
      expect(document.querySelector('[role="alert"]')?.textContent).toContain(
        'Regenerate',
      )
    })
  })
})
