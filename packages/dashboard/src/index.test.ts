/** @file Test safe report embedding. */

import { afterAll, describe, it, vi, expect } from 'vitest'
import { emptyReport } from './report.fixtures.js'

describe('index.ts', async () => {
  vi.doMock('node:fs', () => ({
    readFileSync: vi.fn(() => '<script>__REPORT_JSON__</script>'),
  }))

  const { dashboard } = await import('./index.js')

  afterAll(() => {
    vi.doUnmock('node:fs')
    vi.resetModules()
  })

  describe('dashboard', () => {
    it('should prevent report strings from closing the embedding script', () => {
      const html = dashboard(emptyReport({ repo: '</script>$&' }))
      expect(html).toContain('\\u003c/script>$&')
      expect(html).not.toContain('__REPORT_JSON__')
    })
  })
})
