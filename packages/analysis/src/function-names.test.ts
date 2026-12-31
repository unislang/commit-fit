/** @file Test scoped function naming shared by the Babel and tree-sitter walks. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addPath, functionNames } from './function-names.js'

describe('function-names.ts', () => {
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('functionNames', () => {
    it('should name the module scope before any function', () => {
      expect(functionNames().current()).toBe('(module)')
    })

    it('should prefix nested functions with their parent', () => {
      const names = functionNames()
      expect(names.enter('outer')).toBe('outer')
      expect(names.enter('inner')).toBe('outer.inner')
      expect(names.current()).toBe('outer.inner')
    })

    it('should number repeated names in one scope and restore the parent', () => {
      const names = functionNames()
      names.enter('outer')
      names.enter('(anonymous)')
      names.leave()
      expect(names.enter('(anonymous)')).toBe('outer.(anonymous) #2')
      names.leave()
      names.leave()
      expect(names.current()).toBe('(module)')
    })
  })

  describe('addPath', () => {
    it('should start an unscored scope at one before adding the path', () => {
      const scores = new Map<string, number>()
      addPath(scores, 'f')
      expect(scores).toEqual(new Map([['f', 2]]))
    })

    it('should add one path to a scored scope and leave the others', () => {
      const scores = new Map([
        ['f', 3],
        ['g', 1],
      ])
      addPath(scores, 'f')
      expect(scores).toEqual(
        new Map([
          ['f', 4],
          ['g', 1],
        ]),
      )
    })
  })
})
