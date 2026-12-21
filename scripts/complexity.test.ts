/** @file Review cyclomatic complexity above ten and block new or growing high-complexity functions. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { z } from 'zod'
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { ESLint } from 'eslint'
import tseslint from 'typescript-eslint'
import sonar from 'eslint-plugin-sonarjs'
import { relative } from 'node:path'

describe('complexity.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('complexity', () => {
    it('should prevent new complexity violations and limit existing outliers', async () => {
      const engine = new ESLint({
        overrideConfigFile: true,
        overrideConfig: {
          files: ['**/*.ts'],
          languageOptions: { parser: tseslint.parser },
          plugins: { sonarjs: sonar },
          rules: {
            complexity: ['warn', 10],
            'sonarjs/cognitive-complexity': ['warn', 15],
          },
        },
        ignorePatterns: ['**/*.test.ts', '**/*.d.ts', '**/dist/**'],
      })
      const results = await engine.lintFiles([
        'apps/*/src/**/*.ts',
        'packages/*/src/**/*.ts',
        'packages/*/scripts/**/*.ts',
        'apps/*/scripts/**/*.ts',
        'scripts/**/*.ts',
      ])

      const readings = results.flatMap((result) => {
        const file = relative('.', result.filePath).replaceAll('\\', '/')
        const source = readFileSync(file, 'utf8').split(/\r?\n/)
        return result.messages.map((message) => {
          const rule = message.ruleId
          const found = /(?:complexity of|Complexity from) (\d+)/.exec(
            message.message,
          )
          if (!found || !rule) throw Error(file + ' · ' + message.message)
          const signature = source[message.line - 1]?.trim()
          if (!signature) throw Error('Missing function signature in ' + file)
          return {
            key: file + ' · ' + signature + ' · ' + rule,
            score: Number(found[1]),
          }
        })
      })

      const baseline = z
        .array(z.object({ key: z.string(), score: z.int().positive() }))
        .parse(
          JSON.parse(readFileSync('scripts/complexity-limits.json', 'utf8')),
        )
      const remaining = new Map(baseline.map((row) => [row.key, row.score]))
      const complex = readings.filter((row) => row.score > 15)
      const violations = complex.filter(
        (row) => row.score > (remaining.get(row.key) ?? 15),
      )
      for (const row of complex) remaining.delete(row.key)
      mkdirSync('test-results', { recursive: true })
      writeFileSync(
        'test-results/complexity.json',
        JSON.stringify(readings, null, 2),
      )
      expect(violations).toEqual([])
      expect([...remaining.keys()]).toEqual([])
    }, 60000)
  })
})
