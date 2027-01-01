/** @file Test JSON decoding with and without a byte order mark. */

import { describe, it, expect } from 'vitest'
import { writeFileSync } from 'node:fs'
import { readJson } from './json-file.js'

describe('json-file.ts', () => {
  describe('readJson', () => {
    it.each([
      ['a plain document', '{"a":[1]}'],
      ['a document with a byte order mark', '\uFEFF{"a":[1]}'],
    ])('should decode %s', (_, content) => {
      writeFileSync('data.json', content)
      expect(readJson('data.json')).toEqual({ a: [1] })
    })

    it('should reject malformed JSON', () => {
      writeFileSync('data.json', '{')
      expect(() => readJson('data.json')).toThrow(SyntaxError)
    })

    it('should reject a missing file', () => {
      expect(() => readJson('missing.json')).toThrow('ENOENT')
    })
  })
})
