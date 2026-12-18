/** @file Configure offline dashboard browser tests and diagnostic artifacts. */

import { defineConfig } from 'playwright/test'

const channel = process.env.BROWSER_CHANNEL
export default defineConfig({
  testDir: 'packages/dashboard/src/browser',
  testMatch: '**/*.e2e.test.ts',
  forbidOnly: Boolean(process.env.CI),
  timeout: 45000,
  workers: 2,
  reporter: 'list',
  outputDir: 'test-results/playwright',
  preserveOutput: 'failures-only',
  use: {
    browserName: 'chromium',
    ...(channel ? { channel } : {}),
    offline: true,
    locale: 'en-US',
    timezoneId: 'UTC',
    viewport: { width: 1320, height: 1080 },
    actionTimeout: 8000,
    trace: process.env.COMMIT_FIT_REPORT_DIR ? 'off' : 'retain-on-failure',
    screenshot: process.env.COMMIT_FIT_REPORT_DIR ? 'off' : 'only-on-failure',
  },
})
