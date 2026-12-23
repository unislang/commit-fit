/** @file Verify the vitest configuration contract. */
import { describe, it, beforeEach, afterEach, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import config from './test-config.js'
describe('test-config.ts', () => {
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)
  describe('configuration', () => {
    it('should retain the intended verification policy', () => {
      expect(config.test?.coverage?.thresholds).toMatchObject({
        perFile: true,
        lines: 95,
        functions: 95,
        branches: 95,
        statements: 95,
      })
      expect(config.test?.coverage?.include?.join()).toContain('mjs,cjs')
      expect(config.test?.projects).toHaveLength(2)
      expect(config.test?.reporters).toHaveLength(2)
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
