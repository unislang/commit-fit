/** @file Test literal runtime request extraction from parsed modules. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { references, RequestKind } from './import-graph-references.js'

describe('import-graph-references.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('RequestKind', () => {
    it('should name both loading mechanisms', () => {
      expect(Object.values(RequestKind)).toEqual(['import', 'require'])
    })
  })

  describe('references', () => {
    it('should collect value imports and re-exports once each', () => {
      const found = references(
        "import a from './a'; import './a'; import {b, type T} from './b'; export * from './c'; export {d} from './d'; export const e = 1",
        'ts',
      )
      expect([...found.imports.import]).toEqual(['./a', './b', './c', './d'])
      expect([...found.imports.require]).toEqual([])
      expect(found.computed).toBe(0)
    })

    it('should skip type-only imports and exports', () => {
      const found = references(
        "import type {T} from './t'; import {type X} from './x'; export type {Y} from './y'; export {type Z} from './z'; export type * from './w'",
        'ts',
      )
      expect(found).toEqual({
        imports: { import: new Set(), require: new Set() },
        computed: 0,
      })
    })

    it('should separate dynamic imports from requires and count computed requests', () => {
      const found = references(
        "import('./lazy'); require('./old'); require(name); import(name); other('./ignored')",
        'js',
      )
      expect([...found.imports.import]).toEqual(['./lazy'])
      expect([...found.imports.require]).toEqual(['./old'])
      expect(found.computed).toBe(2)
    })

    it('should throw a syntax error for an invalid module', () => {
      expect(() => references('const =', 'js')).toThrow(SyntaxError)
    })
  })
})
