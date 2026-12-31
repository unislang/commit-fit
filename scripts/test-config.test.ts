/** @file Verify the vitest configuration contract. */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import config from './test-config.js'
describe('test-config.ts', () => {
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
    it('should clear and restore mocks before every test', () => {
      expect(config.test).toMatchObject({
        clearMocks: true,
        restoreMocks: true,
      })
    })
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
