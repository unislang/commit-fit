/** @file Verify that Git, pnpm, ESLint and Prettier agree on staged-file checks. */

import { readFileSync } from 'node:fs'
import { getFileInfo, resolveConfig } from 'prettier'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

describe('staged-files.ts', () => {
  const manifest: unknown = JSON.parse(readFileSync('package.json', 'utf8'))
  const tasks: unknown = JSON.parse(readFileSync('.lintstagedrc.json', 'utf8'))
  const source = '*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}'
  const data = '*.{json,css,html,md,yaml,yml}'
  const glob = `**/*.{${source.slice(3, -1)},${data.slice(3, -1)}}`
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('pre-commit', () => {
    it('should run staged checks through the workspace package manager', () => {
      expect(readFileSync('.husky/pre-commit', 'utf8').trim()).toBe(
        'pnpm check:staged',
      )
      expect(manifest).toMatchObject({
        scripts: {
          prepare: 'husky',
          'check:staged': 'lint-staged --concurrent false',
        },
      })
    })
    it('should fail on lint warnings or an unformatted fix before committing', () => {
      expect(tasks).toEqual({
        [source]: [
          'prettier --write',
          'eslint --fix --max-warnings 0',
          'prettier --check',
        ],
        [data]: 'prettier --write',
      })
      expect(manifest).toMatchObject({
        scripts: {
          format: `prettier --write "${glob}"`,
          'format:check': `prettier --check "${glob}"`,
        },
      })
    })
  })
  describe('resolveConfig', () => {
    it.each([
      'apps/cli/src/index.ts',
      'packages/dashboard/src/browser/explorer.ts',
      'scripts/notices.ts',
    ])('should use the same Prettier rules for %s', async (file) => {
      expect(await resolveConfig(file)).toMatchObject({
        singleQuote: true,
        semi: false,
        endOfLine: 'lf',
      })
    })
  })
  describe('getFileInfo', () => {
    it.each([
      ['examples/demo.html', true],
      ['pnpm-lock.yaml', true],
      ['README.md', false],
      ['scripts/notices.ts', false],
    ] as const)(
      'should apply the intended formatting exclusions to %s',
      async (file, ignored) => {
        expect(
          (await getFileInfo(file, { ignorePath: '.prettierignore' })).ignored,
        ).toBe(ignored)
      },
    )
  })
})
