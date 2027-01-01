// @vitest-environment jsdom
/** @file Check progressive loading, data release and incomplete history handling. */

import { describe, it, vi, expect } from 'vitest'
import { loadHistory } from './history-loader.js'
import { analyze } from '@commit-fit/analysis'
import { rawCommit } from './commit.fixtures.js'
import { emptyReport } from '../report.fixtures.js'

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

  describe('loadHistory', () => {
    it('should yield to the browser, consume data scripts, and refuse truncated histories', async () => {
      document.body.innerHTML = '<main></main>'
      const row = analyze(rawCommit({ date: 'now' }))
      const header = { ...emptyReport(), history: { version: 1, count: 2 } }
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
      const loaded: unknown = expect.objectContaining({
        commits: [
          { ...row, id: '0' },
          { ...row, id: '1' },
        ],
      })
      expect(ready).toHaveBeenCalledExactlyOnceWith(loaded)
      await loadHistory(header, ready)
      expect(ready).toHaveBeenCalledExactlyOnceWith(loaded)
      expect(alert()).toContain('Regenerate')
    })
  })
})
