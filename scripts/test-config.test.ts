/** @file Verify the vitest configuration contract. */
import { describe, it, expect } from 'vitest'
import { globSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import ts from 'typescript'
import config from './test-config.js'
describe('test-config.ts', () => {
  // Every Vitest entry point resets mocks, so no suite needs its own hooks for it.
  const configurations = [
    'vitest.config.ts',
    'vitest.mutation.config.ts',
    'vitest.performance.config.ts',
    'vitest.replay.config.ts',
  ]

  describe('configuration', () => {
    it('should enforce per-file coverage thresholds across both projects', () => {
      const settings = { ...config.test }
      const coverage = { ...settings.coverage }
      expect(coverage.thresholds).toMatchObject({
        perFile: true,
        lines: 95,
        functions: 95,
        branches: 95,
        statements: 95,
      })
      expect(String(coverage.include)).toContain('mjs,cjs')
      expect(settings.projects).toHaveLength(2)
      expect(settings.reporters).toHaveLength(2)
    })
    it('should list every Vitest configuration at the repository root', () => {
      const root = resolve(import.meta.dirname, '..')
      expect(globSync('vitest*.config.ts', { cwd: root }).sort()).toEqual(
        configurations,
      )
    })
    it.each(configurations)(
      'should clear and restore mocks before every test that %s runs',
      async (file) => {
        const loaded: unknown = await import('../' + file)
        expect(loaded).toMatchObject({
          default: { test: { clearMocks: true, restoreMocks: true } },
        })
      },
    )
    it.each(['vitest.config.ts', 'scripts/unit.setup.ts'])(
      'should keep excluded bootstrap %s free of implementation code',
      (file) => {
        const tree = ts.createSourceFile(
          file,
          readFileSync(file, 'utf8'),
          ts.ScriptTarget.Latest,
        )
        expect(tree.statements).toHaveLength(1)
        const statement = tree.statements[0]
        expect(
          statement &&
            (ts.isImportDeclaration(statement) ||
              ts.isExportDeclaration(statement)),
        ).toBe(true)
      },
    )
  })
})
