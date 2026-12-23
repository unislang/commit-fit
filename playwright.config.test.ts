/** @file Verify the playwright configuration contract. */
import { describe, it, beforeEach, afterEach, expect, vi } from 'vitest'
describe('playwright.config.ts', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })
  describe('configuration', () => {
    it('should retain the intended verification policy', async () => {
      vi.stubEnv('COMMIT_FIT_REPORT_DIR', undefined)
      vi.stubEnv('BROWSER_CHANNEL', undefined)
      const { default: config } = await import('./playwright.config.js')
      expect(config).toMatchObject({
        testMatch: '**/*.e2e.test.ts',
        use: {
          offline: true,
          trace: 'retain-on-failure',
          screenshot: 'only-on-failure',
        },
        workers: 2,
      })
    })
    it('should protect private input and use the selected browser channel', async () => {
      vi.stubEnv('COMMIT_FIT_REPORT_DIR', 'private')
      vi.stubEnv('BROWSER_CHANNEL', 'msedge')
      const { default: config } = await import('./playwright.config.js')
      expect(config.use).toMatchObject({
        channel: 'msedge',
        trace: 'off',
        screenshot: 'off',
      })
    })
  })
})
