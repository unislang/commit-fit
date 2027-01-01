/** @file Test that each script dialect parses its own syntax and rejects the others'. */

import { describe, expect, it } from 'vitest'
import { parseModule } from './parse-module.js'

describe('parse-module.ts', () => {
  describe('parseModule', () => {
    it.each([
      ['js', 'return 1'],
      ['jsx', 'const a = <b />'],
      ['ts', 'const a: number = 1'],
      ['tsx', 'const a: unknown = <b />'],
    ] as const)('should parse %s source %j', (syntax, source) => {
      expect(parseModule(source, syntax).program.body).toHaveLength(1)
    })

    it.each([
      ['js', 'const a: number = 1'],
      ['js', 'const a = <b />'],
      ['jsx', 'const a: number = 1'],
      ['ts', 'const a = <b />'],
    ] as const)('should reject %s source %j', (syntax, source) => {
      expect(() => parseModule(source, syntax)).toThrow(SyntaxError)
    })
  })
})
