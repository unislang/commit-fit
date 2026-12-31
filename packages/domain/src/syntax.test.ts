/** @file Test the language lists that select a parser. */

import { describe, expect, it } from 'vitest'
import {
  grammarSyntaxes,
  isScriptSyntax,
  scriptSyntaxes,
  syntaxes,
} from './syntax.js'

describe('syntax.ts', () => {
  describe('syntaxes', () => {
    it('should list Babel dialects before grammar languages, each once', () => {
      expect(syntaxes).toEqual([...scriptSyntaxes, ...grammarSyntaxes])
      expect(new Set(syntaxes).size).toBe(syntaxes.length)
    })
  })

  describe('isScriptSyntax', () => {
    it.each(scriptSyntaxes)('should accept the Babel dialect %s', (syntax) => {
      expect(isScriptSyntax(syntax)).toBe(true)
    })

    it.each(grammarSyntaxes)(
      'should reject the grammar language %s',
      (syntax) => {
        expect(isScriptSyntax(syntax)).toBe(false)
      },
    )
  })
})
