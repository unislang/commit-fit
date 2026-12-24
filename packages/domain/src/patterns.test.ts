/** @file Test the language-neutral structural pattern catalog. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  findPattern,
  patternIds,
  patterns,
  syntaxRoles,
  thresholdOf,
  type Pattern,
  type PatternId,
} from './patterns.js'
import { defaults } from './settings.js'

describe('patterns.ts', () => {
  const policy = defaults.analysis.complexity

  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('patternIds', () => {
    it('should list every catalog entry in traversal order', () => {
      expect(Object.keys(patterns)).toEqual(patternIds)
    })
  })

  describe('patterns', () => {
    it.each([
      ['Long Parameter List', 'function', { kind: 'count', role: 'parameter' }],
      [
        'Missing function documentation',
        'function',
        { kind: 'missing', role: 'documentation' },
      ],
      ['Long Method', 'function', { kind: 'span', unit: 'lines' }],
      ['Loop nesting', 'loop', { kind: 'depth', role: 'loop' }],
      [
        'Nested conditionals',
        'conditional',
        { kind: 'depth', role: 'conditional' },
      ],
      ['Switch Statements', 'switch', { kind: 'count', role: 'case' }],
    ] as const)(
      'should describe %s by a language-neutral signature',
      (id, anchor, measure) => {
        expect(patterns[id].signature).toEqual({
          anchor,
          scope: 'function',
          measure,
        })
        expect(syntaxRoles).toContain(anchor)
      },
    )

    it.each([
      ['Long Parameter List', undefined, undefined],
      ['Missing function documentation', undefined, undefined],
      [
        'Long Method',
        'Method length in lines',
        'Check whether the added lines also introduced more decisions.',
      ],
      ['Loop nesting', 'Nested loop levels', undefined],
      ['Nested conditionals', 'Conditional levels', undefined],
      ['Switch Statements', 'Switch cases', undefined],
    ] as const)(
      'should give %s its chart metric and review guidance',
      (id, metric, review) => {
        const pattern: Pattern = patterns[id]
        expect(pattern.metric).toBe(metric)
        expect(pattern.review).toBe(review)
        expect(pattern.remediation.hint).not.toBe('')
        expect(pattern.remediation.advice).not.toBe('')
      },
    )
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
})
