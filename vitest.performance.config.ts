/** @file Run performance budgets in isolation from parallel coverage workers. */
import { defineConfig } from 'vitest/config'
export default defineConfig({
  test: {
    include: ['scripts/report-performance.test.ts'],
    clearMocks: true,
    restoreMocks: true,
  },
})
