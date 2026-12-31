/** @file Apply strict type-aware linting and enforce TypeScript project source. */

import { readFileSync } from 'node:fs'
import { z } from 'zod'
import js from '@eslint/js'
import type { Linter, Rule } from 'eslint'
import { defineConfig } from 'eslint/config'
import tseslint from 'typescript-eslint'
import zeroTolerance from '@coderrob/eslint-plugin-zero-tolerance'

// Enforce the strict limit by default. The integration gate also checks every
// individual legacy function, so a file ceiling cannot be reused by another function.
const limits = z
  .array(z.object({ key: z.string(), score: z.int().min(36) }))
  .parse(
    JSON.parse(
      readFileSync(
        new URL('./scripts/function-size-limits.json', import.meta.url),
        'utf8',
      ),
    ),
  )
const ceilings = new Map<string, number>()
for (const { key, score } of limits) {
  const path = key.slice(0, key.indexOf(' · '))
  ceilings.set(path, Math.max(ceilings.get(path) ?? 35, score))
}
/**
 * Tell an object from null and from primitive values.
 * @param value - Candidate value.
 * @returns Whether the value can carry properties.
 */
function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null
}

/**
 * Tell an ESLint rule module from other plugin exports.
 * @param value - Candidate rule.
 * @returns Whether the value has a `create` function.
 */
function isRule(value: unknown): value is Rule.RuleModule {
  return (
    isObject(value) && 'create' in value && typeof value.create === 'function'
  )
}

/**
 * Keep the rule modules of a plugin whose rules are typed as unknown.
 * @param rules - Plugin rules by name.
 * @returns Rule modules by name.
 */
function ruleModules(rules: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(rules).filter((entry): entry is [string, Rule.RuleModule] =>
      isRule(entry[1]),
    ),
  )
}

export default defineConfig(
  {
    ignores: [
      'coverage/**',
      '.commit-fit/**',
      '.commit-fit-cache/**',
      'test-results/**',
      'playwright-report/**',
      '**/dist/**',
      '**/node_modules/**',
    ],
  },
  {
    files: ['**/*.{ts,tsx,mts,cts}'],
    extends: [js.configs.recommended, ...tseslint.configs.strictTypeChecked],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unsafe-type-assertion': 'error',
      '@typescript-eslint/no-unnecessary-condition': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
    },
  },
  {
    // Name types where they are defined instead of deriving them by index.
    files: ['**/*.{ts,tsx,mts,cts}'],
    plugins: { 'zero-tolerance': { rules: ruleModules(zeroTolerance.rules) } },
    rules: {
      'zero-tolerance/no-indexed-access-types': 'error',
    },
  },
  {
    // Keep every function, tests included, to at most three independent paths.
    files: ['**/*.{ts,tsx,mts,cts}'],
    ignores: ['**/*.d.ts'],
    rules: { complexity: ['error', 3] },
  },
  {
    files: ['**/*.{ts,tsx,mts,cts}'],
    ignores: ['**/*.test.*', '**/*.d.ts'],
    rules: {
      'max-lines-per-function': [
        'error',
        { max: 35, skipComments: true, skipBlankLines: true },
      ],
      'max-lines': [
        'error',
        { max: 350, skipComments: true, skipBlankLines: true },
      ],
    },
  },
  ...Array.from(ceilings, ([file, max]): Linter.Config => ({
    files: [file],
    rules: {
      'max-lines-per-function': [
        'error',
        { max, skipComments: true, skipBlankLines: true },
      ],
    },
  })),
  {
    files: ['apps/*/src/**/*.ts', 'packages/*/src/**/*.ts'],
    ignores: ['**/*.test.ts', '**/*.d.ts'],
    rules: {
      '@typescript-eslint/max-params': [
        'error',
        { max: 5, countVoidThis: false },
      ],
    },
  },
  {
    files: ['apps/cli/src/**/*.ts'],
    ignores: ['**/*.test.ts'],
    rules: { 'no-console': 'error' },
  },
  {
    files: [
      'apps/cli/src/commands/impact.ts',
      'packages/dashboard/src/browser/{contribution-panel,explorer,activity-view,activity-grid}.ts',
      'apps/cli/src/commands/{query,rewrite}.ts',
      'apps/cli/src/repository-scan.ts',
      'apps/cli/src/{logger,output,presentation}.ts',
      'apps/cli/src/impact-view.ts',
      'packages/analysis/src/{impact,line-coverage}.ts',
    ],
    rules: {
      'prefer-template': 'error',
    },
  },
  {
    files: ['**/*.{js,jsx,cjs,mjs}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        { selector: 'Program', message: 'Use TypeScript for project source.' },
      ],
    },
  },
)
