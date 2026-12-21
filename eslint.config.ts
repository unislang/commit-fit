/** @file Apply strict type-aware linting and enforce TypeScript project source. */

import js from '@eslint/js'
import { defineConfig } from 'eslint/config'
import tseslint from 'typescript-eslint'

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
      'max-lines-per-function': [
        'error',
        { max: 35, skipComments: true, skipBlankLines: true },
      ],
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
