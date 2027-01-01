/** @file Configure the isolated replay integration suite. */

import { defineConfig } from 'vitest/config'
export default defineConfig({
  test: {
    include: ['apps/cli/src/commands/replay/command.e2e.test.ts'],
    testTimeout: 90000,
    clearMocks: true,
    restoreMocks: true,
  },
})
