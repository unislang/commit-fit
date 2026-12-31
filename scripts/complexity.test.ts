/** @file Block new or growing function size and complexity violations across workspace source. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { z } from 'zod'
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { ESLint, type Linter } from 'eslint'
import tseslint from 'typescript-eslint'
import sonar from 'eslint-plugin-sonarjs'
import { relative } from 'node:path'

describe('complexity.ts', () => {
  type Reading = { key: string; score: number }

  /**
   * Spend each legacy allowance once, even for callbacks with identical source signatures.
   * @param readings - All measured scores in source order.
   * @param baseline - Previously accepted high scores.
   * @returns New or increased readings and allowances no longer used.
   */
  function compareScores(
    readings: readonly Reading[],
    baseline: readonly Reading[],
  ) {
    const remaining = new Map(baseline.map((row) => [row.key, row.score]))
    const violations = readings.filter((row) => {
      const maximum = ceiling(row.key)
      if (row.score <= maximum) return false
      const limit = remaining.get(row.key) ?? maximum
      remaining.delete(row.key)
      return row.score > limit
    })
    return { violations, unused: [...remaining.keys()] }
  }

  /**
   * Choose the limit that applies to a reading without an allowance.
   * @param key - File, signature and rule of the reading.
   * @returns The line limit for size readings and the score limit otherwise.
   */
  function ceiling(key: string) {
    return key.endsWith(' · max-lines-per-function') ? 35 : 15
  }

  /**
   * Read the rule and the measured score from one lint message.
   * @param file - Workspace path of the linted module.
   * @param message - Size or complexity warning.
   * @returns The rule name and the score in its message.
   * @throws If the message carries no rule or no score.
   */
  function measured(file: string, message: Linter.LintMessage) {
    const rule = message.ruleId
    const found =
      /(?:complexity of |Complexity from |too many lines \()(\d+)/.exec(
        message.message,
      )
    if (!found || !rule) throw Error(file + ' · ' + message.message)
    return { rule, score: Number(found[1]) }
  }

  /**
   * Read the trimmed source line on which a function starts.
   * @param file - Workspace path of the linted module.
   * @param source - Lines of the module.
   * @param line - One-based line of the warning.
   * @returns The signature line used in allowance keys.
   * @throws If the line is blank or outside the module.
   */
  function signatureAt(file: string, source: readonly string[], line: number) {
    const signature = source[line - 1]?.trim()
    if (!signature) throw Error('Missing function signature in ' + file)
    return signature
  }

  /**
   * Read the recorded ceilings of individual functions.
   * @param file - JSON list of function keys and scores.
   * @param score - Contract every recorded score must satisfy.
   * @returns Validated ceilings.
   * @throws If the file is unreadable or an entry breaks the contract.
   */
  function ceilings(file: string, score: z.ZodType<number>) {
    return z
      .array(z.object({ key: z.string(), score }))
      .parse(JSON.parse(readFileSync(file, 'utf8')))
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('compareScores', () => {
    const reading = { key: 'callback', score: 16 }
    it('should reject new and growing long functions, including callbacks', () => {
      const key = 'input.ts · (row) => { · max-lines-per-function'
      const atLimit = { key, score: 35 }
      const existing = { key, score: 36 }
      const grown = { key, score: 37 }
      expect(compareScores([atLimit, existing], []).violations).toEqual([
        existing,
      ])
      expect(compareScores([existing, grown], [existing]).violations).toEqual([
        grown,
      ])
      expect(compareScores([atLimit], [existing]).unused).toEqual([key])
    })
    it('should reject duplicate uses of one allowance', () => {
      expect(compareScores([reading, reading], [reading])).toEqual({
        violations: [reading],
        unused: [],
      })
    })
    it('should reject a higher score and identify retired allowances', () => {
      expect(
        compareScores(
          [reading, { key: 'old', score: 15 }],
          [
            { ...reading, score: 15 },
            { key: 'old', score: 19 },
          ],
        ),
      ).toEqual({ violations: [reading], unused: ['old'] })
    })
  })

  describe('complexity', () => {
    it('should prevent new complexity violations and limit existing outliers', async () => {
      const engine = new ESLint({
        overrideConfigFile: true,
        overrideConfig: {
          files: ['**/*.{ts,tsx,cts,mts}'],
          languageOptions: { parser: tseslint.parser },
          plugins: { sonarjs: sonar },
          rules: {
            'max-lines-per-function': [
              'warn',
              { max: 35, skipComments: true, skipBlankLines: true },
            ],
            complexity: ['warn', 10],
            'sonarjs/cognitive-complexity': ['warn', 15],
          },
        },
        ignorePatterns: [
          '**/*.test.*',
          '**/*.d.ts',
          '**/dist/**',
          '**/node_modules/**',
        ],
      })
      const results = await engine.lintFiles([
        '*.{ts,tsx,mts,cts}',
        '{apps,packages,scripts}/**/*.{ts,tsx,mts,cts}',
      ])

      const readings = results.flatMap((result) => {
        const file = relative('.', result.filePath).replaceAll('\\', '/')
        const source = readFileSync(file, 'utf8').split(/\r?\n/)
        return result.messages.map((message) => {
          const { rule, score } = measured(file, message)
          const signature = signatureAt(file, source, message.line)
          return { key: file + ' · ' + signature + ' · ' + rule, score }
        })
      })

      const baseline = ceilings(
        'scripts/complexity-limits.json',
        z.int().positive(),
      )
      const sizes = ceilings(
        'scripts/function-size-limits.json',
        z.int().min(36),
      )
      const { violations, unused } = compareScores(readings, [
        ...baseline,
        ...sizes,
      ])
      mkdirSync('test-results', { recursive: true })
      writeFileSync(
        'test-results/complexity.json',
        JSON.stringify(readings, null, 2),
      )
      expect(violations).toEqual([])
      expect(unused).toEqual([])
    }, 60000)
  })
})
