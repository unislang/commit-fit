/** @file Enforce colocated tests and independent per-file coverage thresholds. */

import { defineConfig } from 'vitest/config'
import { resolve } from 'node:path'
import { globSync } from 'node:fs'
import { coverageInventory } from './coverage-inventory.js'

const modules = '*.{ts,mts,cts,js,mjs,cjs,tsx,jsx}'
const include = [modules, `{apps,packages,scripts}/**/${modules}`]
const inventory = coverageInventory(
  globSync(include, {
    exclude: ['**/node_modules/**', '**/dist/**', '**/coverage/**'],
  }),
)

const integration = [
  '{apps,packages,scripts}/**/*.integration.test.ts',
  'scripts/{architecture,complexity,distribution,documentation,mastra-conventions,generate-demo}.test.ts',
  'scripts/*config*.test.ts',
  '*.config.test.ts',
]

// Subpath entries come first: a package alias also matches its subpaths.
const aliases: [string, string][] = [
  [
    '@commit-fit/analysis/tree-sitter',
    resolve('packages/analysis/src/tree-sitter.ts'),
  ],
  ...[
    'domain',
    'analysis',
    'ai',
    'git',
    'i18n',
    'dashboard',
    'replay',
    'composition',
    'reporting',
  ].map((name): [string, string] => [
    '@commit-fit/' + name,
    resolve('packages', name, 'src/index.ts'),
  ]),
]

export default defineConfig({
  resolve: {
    alias: Object.fromEntries(aliases),
  },
  test: {
    reporters: ['default', inventory],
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
    clearMocks: true,
    restoreMocks: true,
    coverage: {
      provider: 'v8',
      include,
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
