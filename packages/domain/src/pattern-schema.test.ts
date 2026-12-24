/** @file Test validation of language-neutral pattern queries and measures. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  locateCapture,
  nodeQuerySchema,
  patternSchema,
  resolveCapture,
  signatureSchema,
  syntaxRoles,
  thresholdSchema,
  type NodeQuery,
} from './pattern-schema.js'

describe('pattern-schema.ts', () => {
  const choice: NodeQuery = {
    role: 'switch',
    capture: 'switch',
    children: [{ role: 'case', capture: 'case', quantifier: '*' }],
  }
  const documented: NodeQuery = {
    role: 'function',
    capture: 'function',
    children: [{ role: 'documentation', capture: 'doc', quantifier: '?' }],
  }

  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('syntaxRoles', () => {
    it('should name each role once', () => {
      expect(new Set(syntaxRoles).size).toBe(syntaxRoles.length)
    })
  })

  describe('nodeQuerySchema', () => {
    it('should parse nested children recursively', () => {
      const nested: NodeQuery = {
        role: 'loop',
        children: [{ role: 'conditional', children: [{ role: 'switch' }] }],
      }
      expect(nodeQuerySchema.parse(nested)).toEqual(nested)
    })

    it.each([
      [{ role: 'statement' }],
      [{ role: 'loop', capture: 'Upper' }],
      [{ role: 'loop', quantifier: '{2}' }],
      [{ role: 'loop', children: [{ role: 'block' }] }],
    ])('should reject the invalid query %j', (query) => {
      expect(nodeQuerySchema.safeParse(query).success).toBe(false)
    })
  })

  describe('locateCapture', () => {
    it.each([
      ['switch', 'root'],
      ['case', 'child'],
    ] as const)('should find @%s at the %s', (name, at) => {
      expect(locateCapture(choice, name)?.at).toBe(at)
    })

    it('should return undefined for an unknown capture', () => {
      expect(locateCapture(choice, 'loop')).toBeUndefined()
      expect(locateCapture({ role: 'loop' }, 'loop')).toBeUndefined()
    })
  })

  describe('resolveCapture', () => {
    it.each([
      [choice, { kind: 'count', capture: 'case' }],
      [choice, { kind: 'depth', capture: 'switch' }],
      [choice, { kind: 'span', capture: 'switch', unit: 'lines' }],
      [documented, { kind: 'missing', capture: 'doc' }],
    ] as const)('should resolve a valid capture %#', (query, measure) => {
      expect(resolveCapture({ query, measure })).toEqual({
        node: locateCapture(query, measure.capture)?.node,
      })
    })

    it.each([
      [choice, { kind: 'count', capture: 'loop' }, 'Unknown capture @loop'],
      [
        choice,
        { kind: 'count', capture: 'switch' },
        'A count measure needs a child capture',
      ],
      [
        choice,
        { kind: 'span', capture: 'case', unit: 'lines' },
        'A span measure needs a root capture',
      ],
      [
        choice,
        { kind: 'missing', capture: 'case' },
        'A missing measure needs an optional (?) capture',
      ],
    ] as const)(
      'should explain an invalid capture %#',
      (query, measure, problem) => {
        expect(resolveCapture({ query, measure })).toEqual({ problem })
      },
    )
  })

  describe('signatureSchema', () => {
    it('should accept a signature whose measure uses a valid capture', () => {
      const signature = {
        query: choice,
        measure: { kind: 'count', capture: 'case' },
      }
      expect(signatureSchema.parse(signature)).toEqual(signature)
    })

    it('should reject a signature with an unknown capture', () => {
      const result = signatureSchema.safeParse({
        query: choice,
        measure: { kind: 'count', capture: 'loop' },
      })
      expect(result.error?.issues.map((issue) => issue.message)).toEqual([
        'Unknown capture @loop',
      ])
    })
  })

  describe('thresholdSchema', () => {
    it.each([
      [{ value: 2 }],
      [{ setting: 'maxParameters', offset: 1 }],
      [{ setting: 'switchCases' }],
    ])('should accept the threshold %j', (threshold) => {
      expect(thresholdSchema.parse(threshold)).toEqual(threshold)
    })

    it.each([[{ value: 0 }], [{ setting: 'batchSize' }], [{}]])(
      'should reject the threshold %j',
      (threshold) => {
        expect(thresholdSchema.safeParse(threshold).success).toBe(false)
      },
    )
  })

  describe('patternSchema', () => {
    it('should accept a pattern defined only as data', () => {
      const pattern = {
        summary: 'A switch has many cases.',
        signature: {
          query: choice,
          measure: { kind: 'count', capture: 'case' },
        },
        threshold: { value: 3 },
        remediation: { hint: 'Split', advice: 'Split the switch.' },
      }
      expect(patternSchema.parse(pattern)).toEqual(pattern)
    })

    it('should reject a pattern without remediation advice', () => {
      expect(
        patternSchema.safeParse({
          summary: 'x',
          signature: {
            query: choice,
            measure: { kind: 'count', capture: 'case' },
          },
          threshold: { value: 1 },
          remediation: { hint: 'x', advice: '' },
        }).success,
      ).toBe(false)
    })
  })
})
