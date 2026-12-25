/** @file Test validation of language-neutral pattern queries and measures. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  locateCapture,
  nodeQuerySchema,
  patternSchema,
  patternTextSchema,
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
    const pattern = {
      summary: 'A switch has many cases.',
      signature: {
        query: choice,
        measure: { kind: 'count', capture: 'case' },
      },
      threshold: { value: 3 },
      rationale: 'Three cases already read better as a lookup.',
      remediation: { hint: 'Split', advice: 'Split the switch.' },
      translations: {
        es: {
          summary: 'Un switch tiene muchos casos.',
          hint: 'Dividir',
          advice: 'Divide el switch.',
        },
      },
    }

    it('should accept a pattern defined only as data', () => {
      expect(patternSchema.parse(pattern)).toEqual(pattern)
    })

    it.each([
      ['remediation advice', { remediation: { hint: 'x', advice: '' } }],
      ['a rationale', { rationale: '' }],
      ['a translation', { translations: {} }],
    ])('should reject a pattern without %s', (_, change) => {
      expect(patternSchema.safeParse({ ...pattern, ...change }).success).toBe(
        false,
      )
    })

    it.each([
      ['metric', { ...pattern, metric: 'Cases' }],
      [
        'review',
        {
          ...pattern,
          translations: {
            es: { ...pattern.translations.es, review: 'Revisa.' },
          },
        },
      ],
    ])(
      'should require the %s translation exactly when English has it',
      (field, invalid) => {
        const result = patternSchema.safeParse(invalid)
        expect(result.error?.issues).toMatchObject([
          {
            path: ['translations', 'es', field],
            message: 'Translate ' + field + ' exactly when English has it',
          },
        ])
      },
    )

    it('should accept matching optional text in both languages', () => {
      const complete = {
        ...pattern,
        metric: 'Cases',
        review: 'Review.',
        translations: {
          es: {
            ...pattern.translations.es,
            metric: 'Casos',
            review: 'Revisa.',
          },
        },
      }
      expect(patternSchema.parse(complete)).toEqual(complete)
    })
  })

  describe('patternTextSchema', () => {
    it('should reject empty text', () => {
      expect(
        patternTextSchema.safeParse({ summary: '', hint: 'h', advice: 'a' })
          .success,
      ).toBe(false)
    })
  })
})
