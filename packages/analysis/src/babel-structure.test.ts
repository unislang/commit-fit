/** @file Test Babel measurement of structural patterns in one source version. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { measureStructure } from './babel-structure.js'

describe('babel-structure.ts', () => {
  const source = [
    'export function outer(a, b, c, d, e, f) {',
    '  const inner = (x) => { for (;;) { for (;;) {} } }',
    '}',
  ].join('\n')

  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('measureStructure', () => {
    it('should key measurements by scoped function name and pattern', () => {
      const measured = measureStructure(source, 'ts', 'off')
      expect(measured.get('["outer","Long Parameter List"]')).toMatchObject({
        line: 1,
        value: 6,
      })
      expect(measured.get('["outer.inner","Loop nesting"]')).toMatchObject({
        line: 2,
        value: 2,
      })
    })

    it('should measure missing documentation under the given mode', () => {
      const key = '["outer","Missing function documentation"]'
      expect(measureStructure(source, 'ts', 'exports').get(key)).toMatchObject({
        value: 7,
      })
      expect(measureStructure(source, 'ts', 'off').get(key)).toMatchObject({
        value: 0,
      })
    })

    it('should throw for source the dialect cannot parse', () => {
      expect(() => measureStructure('const x = <div />', 'ts', 'off')).toThrow(
        SyntaxError,
      )
    })
  })
})
