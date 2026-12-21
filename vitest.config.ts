/** @file Enforce colocated tests and independent per-file coverage thresholds. */

import { defineConfig } from 'vitest/config'
import { resolve, join } from 'node:path'
import { existsSync, readdirSync } from 'node:fs'

const extensions = /\.(?:[cm]?[jt]s|[jt]sx)$/
const integration = [
  '{apps,packages,scripts}/**/*.integration.test.ts',
  'scripts/{architecture,complexity,distribution,documentation,mastra-conventions,generate-demo}.test.ts',
  'scripts/*config*.test.ts',
  '*.config.test.ts',
]

/**
 * Verify source and configuration files have a direct sibling unit suite.
 * @param directory - Workspace directory, including the root.
 * @throws If the directory is unavailable or a test is missing.
 */
function verifyTestLocations(directory: string) {
  for (const file of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, file.name)
    if (file.isDirectory()) {
      if (['node_modules', 'dist', 'coverage'].includes(file.name)) continue
      if (
        directory !== '.' ||
        ['apps', 'packages', 'scripts'].includes(file.name)
      )
        verifyTestLocations(path)
    } else if (extensions.test(path) && !/\.(?:test|d)\.ts$/.test(path)) {
      const sibling = path.replace(extensions, '.test.ts')
      if (!existsSync(sibling)) throw Error(`Missing colocated test ${sibling}`)
    }
  }
}
verifyTestLocations('.')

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
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['{apps,packages,scripts}/**/*.test.ts'],
          exclude: [
            '**/dist/**',
            '**/node_modules/**',
            '**/*.e2e.test.ts',
            'scripts/report-performance.test.ts',
            ...integration,
          ],
          setupFiles: ['./scripts/unit.setup.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          include: integration,
          exclude: ['**/dist/**', '**/node_modules/**', '.commit-fit/**'],
        },
      },
    ],
    testTimeout: 30000,
    restoreMocks: true,
    coverage: {
      provider: 'v8',
      include: [
        '*.{ts,mts,cts,js,mjs,cjs,tsx,jsx}',
        '{apps,packages,scripts}/**/*.{ts,mts,cts,js,mjs,cjs,tsx,jsx}',
      ],
      exclude: [
        '.commit-fit/**',
        '**/*.test.ts',
        '**/*.d.ts',
        '**/dist/**',
        '**/node_modules/**',
      ],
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
