// @vitest-environment jsdom
/** @file Check progressive loading, data release and incomplete history handling. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { loadHistory } from './history-loader.js'
import { analyze } from '@commit-fit/analysis'

describe('history-loader.ts', () => {
  /**
   * Read whether the report region is concealed.
   * @returns Hidden state, when the region exists.
   */
  function concealed() {
    return document.querySelector('main')?.hidden
  }

  /**
   * Read the failure notice.
   * @returns Alert text, when an alert is displayed.
   */
  function alert() {
    return document.querySelector('[role="alert"]')?.textContent
  }

  /**
   * Embed one history block holding a single row.
   * @param row - Serializable commit.
   * @param offset - Position of the row in the history.
   */
  function embed(row: object, offset: number) {
    const script = document.createElement('script')
    script.type = 'application/json'
    script.dataset.history = ''
    script.textContent = JSON.stringify({
      offset,
      rows: [{ ...row, id: String(offset) }],
    })
    document.body.append(script)
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('loadHistory', () => {
    it('should yield to the browser, consume data scripts, and refuse truncated histories', async () => {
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
      embed(row, 0)
      embed(row, 1)
      vi.spyOn(performance, 'now').mockReturnValueOnce(0).mockReturnValue(24)
      const ready = vi.fn()
      const done = loadHistory(header, ready)
      expect(concealed()).toBe(true)
      expect(document.body.textContent).toContain('Opening 1 of 2')
      await done
      expect(concealed()).toBe(false)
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
      expect(alert()).toContain('Regenerate')
    })
  })
})
