/** @file Test the language-neutral structural pattern catalog. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  findPattern,
  patternEntries,
  patternIds,
  patterns,
  thresholdOf,
  type PatternId,
} from './patterns.js'
import { patternSchema, type Pattern } from './pattern-schema.js'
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

  describe('patternEntries', () => {
    it('should pair each identifier with its pattern in traversal order', () => {
      expect(patternEntries).toEqual(patternIds.map((id) => [id, patterns[id]]))
    })
  })

  describe('patterns', () => {
    it.each([
      ['Long Parameter List', 'function', 'parameter', 'count'],
      [
        'Missing function documentation',
        'function',
        'documentation',
        'missing',
      ],
      ['Long Method', 'function', 'function', 'span'],
      ['Loop nesting', 'loop', 'loop', 'depth'],
      ['Nested conditionals', 'conditional', 'conditional', 'depth'],
      ['Switch Statements', 'switch', 'case', 'count'],
    ] as const)(
      'should anchor %s on a %s query and measure @%s by %s',
      (id, role, capture, kind) => {
        const { query, measure } = patterns[id].signature
        expect(query.role).toBe(role)
        expect(measure).toMatchObject({ kind, capture })
      },
    )

    it.each(patternIds)('should satisfy the pattern schema for %s', (id) => {
      expect(patternSchema.parse(patterns[id])).toEqual(patterns[id])
    })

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
