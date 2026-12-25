/** @file Test validation of structural pattern examples. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  patternExampleSchema,
  patternExamplesSchema,
  patternSlug,
} from './pattern-examples.js'

describe('pattern-examples.ts', () => {
  const reporting = {
    name: 'Reports',
    syntax: 'ts',
    source: ['function f(a, b) {}'],
    reports: [{ line: 1, value: 2 }],
  }
  const quiet = { ...reporting, name: 'Quiet', reports: [] }

  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('patternExampleSchema', () => {
    it('should default to the exports mode and the default settings', () => {
      expect(patternExampleSchema.parse(reporting)).toEqual({
        ...reporting,
        documentation: 'exports',
        settings: {},
      })
    })

    it('should accept a threshold setting override', () => {
      const example = { ...reporting, settings: { longMethodLines: 4 } }
      expect(patternExampleSchema.parse(example).settings).toEqual({
        longMethodLines: 4,
      })
    })

    it.each([
      ['an unknown syntax', { ...reporting, syntax: 'py' }],
      ['empty source', { ...reporting, source: [] }],
      ['an unknown setting', { ...reporting, settings: { batchFiles: 1 } }],
      ['a zero line', { ...reporting, reports: [{ line: 0, value: 1 }] }],
      [
        'an unknown report field',
        { ...reporting, reports: [{ line: 1, value: 1, name: 'f' }] },
      ],
    ])('should reject %s', (_, example) => {
      expect(patternExampleSchema.safeParse(example).success).toBe(false)
    })
  })

  describe('patternExamplesSchema', () => {
    it('should accept a reporting and a no-match example', () => {
      const parsed = patternExamplesSchema.parse({
        pattern: 'Long Parameter List',
        examples: [reporting, quiet],
      })
      expect(parsed.examples.map((e) => e.name)).toEqual(['Reports', 'Quiet'])
    })

    it.each([
      [[reporting], 'Add a no-match example'],
      [[quiet], 'Add a reporting example'],
    ])('should require both kinds of example', (examples, message) => {
      const result = patternExamplesSchema.safeParse({ pattern: 'P', examples })
      expect(result.error?.issues.map((issue) => issue.message)).toEqual([
        message,
      ])
    })
  })

  describe('patternSlug', () => {
    it.each([
      ['Long Parameter List', 'long-parameter-list'],
      ['Missing function documentation', 'missing-function-documentation'],
      ['  O(n²) loops! ', 'o-n-loops'],
    ])('should turn %j into %j', (id, slug) => {
      expect(patternSlug(id)).toBe(slug)
    })
  })
})
