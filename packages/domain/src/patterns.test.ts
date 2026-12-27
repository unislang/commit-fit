/** @file Test the language-neutral structural pattern catalog. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  findPattern,
  patternEntries,
  patternIds,
  patterns,
  patternText,
  thresholdOf,
  type PatternId,
} from './patterns.js'
import { patternSchema } from './pattern-schema.js'
import { defaults } from './settings.js'

describe('patterns.ts', () => {
  const policy = defaults.analysis.complexity

  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('patternIds', () => {
    it('should keep the persisted identifiers in their released order', () => {
      expect(patternIds.slice(0, 7)).toEqual([
        'Long Parameter List',
        'Missing function documentation',
        'Long Method',
        'Loop nesting',
        'Nested conditionals',
        'Switch Statements',
        'Conditional cascade',
      ])
    })

    it('should list every catalog entry in traversal order', () => {
      expect(Object.keys(patterns)).toEqual(patternIds)
    })
  })

  describe('patternEntries', () => {
    it('should pair each identifier with its pattern in traversal order', () => {
      expect(patternEntries).toEqual(patternIds.map((id) => [id, patterns[id]]))
    })
  })

  describe('patterns', () => {
    it.each(patternIds)('should satisfy the pattern schema for %s', (id) => {
      expect(patternSchema.parse(patterns[id])).toEqual(patterns[id])
    })
  })

  describe('findPattern', () => {
    it.each(patternIds)('should find the %s pattern', (id) => {
      expect(findPattern(id)).toBe(patterns[id])
    })

    it.each(['Complexity increase', 'toString', 'constructor', ''])(
      'should return undefined for the non-pattern rule %j',
      (rule) => {
        expect(findPattern(rule)).toBeUndefined()
      },
    )
  })

  describe('thresholdOf', () => {
    it.each([
      ['Long Parameter List', policy.maxParameters + 1],
      ['Missing function documentation', 1],
      ['Long Method', policy.longMethodLines],
      ['Loop nesting', 2],
      ['Nested conditionals', policy.nestedConditions],
      ['Switch Statements', policy.switchCases],
      ['Conditional cascade', policy.cascadeBranches],
    ] satisfies [PatternId, number][])(
      'should resolve the %s threshold from the default policy',
      (id, expected) => {
        expect(thresholdOf(patterns[id], policy)).toBe(expected)
      },
    )

    it('should follow a configured setting and its offset', () => {
      const custom = { ...policy, maxParameters: 2, longMethodLines: 9 }
      expect(thresholdOf(patterns['Long Parameter List'], custom)).toBe(3)
      expect(thresholdOf(patterns['Long Method'], custom)).toBe(9)
    })
  })

  describe('patternText', () => {
    it('should read English from the definition', () => {
      expect(patternText(patterns['Long Method'], 'en')).toEqual({
        summary:
          'A function spans more source lines than the configured limit.',
        hint: 'Extract Function',
        advice: patterns['Long Method'].remediation.advice,
        metric: 'Method length in lines',
        review: 'Check whether the added lines also introduced more decisions.',
      })
    })

    it('should leave absent English fields undefined', () => {
      const text = patternText(patterns['Long Parameter List'], 'en')
      expect(text.metric).toBeUndefined()
      expect(text.review).toBeUndefined()
    })

    it.each(patternIds)('should read the Spanish translation of %s', (id) => {
      expect(patternText(patterns[id], 'es')).toBe(patterns[id].translations.es)
    })
  })
})
