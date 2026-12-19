/** @file Enforce colocated tests and independent per-file coverage thresholds. */

import { defineConfig } from 'vitest/config'
import { resolve, join } from 'node:path'
import { existsSync, readdirSync } from 'node:fs'

// An indirect import can yield high coverage without a sibling test.
/**
 * Recursively check implementation files for sibling tests.
 * @param directory - Workspace source directory.
 * @throws For inaccessible directories or a missing test module.
 */
function verifyTestLocations(directory: string) {
  for (const file of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, file.name)
    if (file.isDirectory()) {
      if (!['node_modules', 'dist', 'coverage'].includes(file.name))
        verifyTestLocations(path)
    } else if (
      file.name.endsWith('.ts') &&
      !file.name.endsWith('.test.ts') &&
      !file.name.endsWith('.d.ts')
    ) {
      const sibling = path.slice(0, -3) + '.test.ts'
      if (!existsSync(sibling)) throw Error('Missing colocated test ' + sibling)
    }
  }
}
for (const root of ['apps', 'packages', 'scripts']) verifyTestLocations(root)

export default defineConfig({
  resolve: {
    alias: Object.fromEntries(
      [
        'domain',
        'analysis',
        'ai',
        'git',
        'dashboard',
        'replay',
        'composition',
        'reporting',
      ].map((name) => [
        '@commit-fit/' + name,
        resolve('packages', name, 'src/index.ts'),
      ]),
    ),
  },
  test: {
    include: [
      'apps/**/*.test.ts',
      'packages/**/*.test.ts',
      'scripts/**/*.test.ts',
    ],
    exclude: [
      '**/node_modules/**',
      '**/dist/**',
      '**/*.e2e.test.ts',
      'scripts/report-performance.test.ts',
    ],
    testTimeout: 30000,
    restoreMocks: true,
    coverage: {
      provider: 'v8',
      include: [
        'apps/*/src/**/*.ts',
        'packages/*/src/**/*.ts',
        'scripts/**/*.ts',
        'apps/*/scripts/**/*.ts',
        'packages/*/scripts/**/*.ts',
      ],
      exclude: ['**/*.test.ts', '**/*.d.ts'],
      reporter: ['text', 'json', 'json-summary', 'html'],
      thresholds: {
        perFile: true,
        lines: 95,
        functions: 95,
        branches: 95,
        statements: 95,
      },
      reportOnFailure: true,
    },
  },
})
