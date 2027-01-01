/** @file Test the object guard shared by the workspace tools. */
import { describe, it, expect } from 'vitest'
import { isObject } from './is-object.js'

describe('is-object.ts', () => {
  describe('isObject', () => {
    it.each([
      [{}, true],
      [[], true],
      [null, false],
      [undefined, false],
      ['text', false],
      [3, false],
    ])('should tell whether %j can carry properties', (value, expected) => {
      expect(isObject(value)).toBe(expected)
    })
  })
})
