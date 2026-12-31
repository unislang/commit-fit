/** @file Keep the mutation harness focused on replay statistics and repository outcome comparisons. */
import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'
export default defineConfig({
  resolve: {
    alias: { '@commit-fit/domain': resolve('packages/domain/src/index.ts') },
  },
  test: {
    include: [
      'packages/domain/src/paired.test.ts',
      'packages/reporting/src/*.test.ts',
    ],
    clearMocks: true,
    restoreMocks: true,
  },
})
