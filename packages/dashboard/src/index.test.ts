/** @file Test safe report embedding. */

import {
  afterAll,
  describe,
  beforeEach,
  afterEach,
  it,
  vi,
  expect,
} from 'vitest'

describe('index.ts', async () => {
  vi.doMock('node:fs', () => ({
    readFileSync: vi.fn(() => '<script>__REPORT_JSON__</script>'),
  }))

  const { dashboard } = await import('./index.js')

  afterAll(() => {
    vi.doUnmock('node:fs')
    vi.resetModules()
  })

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('dashboard', () => {
    it('should prevent report strings from closing the embedding script', () => {
      const html = dashboard({
        repo: '</script>$&',
        head: 'a',
        generated: 'now',
        provider: 'offline',
        commits: [],
        profiles: [],
      })
      expect(html).toContain('\\u003c/script>$&')
      expect(html).not.toContain('__REPORT_JSON__')
    })
  })
})
