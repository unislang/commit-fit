/** @file Test the Babel binding for language-neutral syntax roles. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as ast from '@babel/types'
import {
  babelBinding,
  childrenOf,
  functionOf,
  roleOf,
} from './babel-binding.js'

describe('babel-binding.ts', () => {
  const block = ast.blockStatement([])
  const cases = [
    ast.switchCase(ast.numericLiteral(1), []),
    ast.switchCase(null, []),
  ]
  const choice = ast.switchStatement(ast.identifier('x'), cases)
  const arrow = ast.arrowFunctionExpression([], block)

  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('babelBinding', () => {
    it.each([
      ['function', 'Function'],
      ['loop', 'Loop'],
    ] as const)('should bind %s to every Babel %s alias', (role, alias) => {
      expect([...babelBinding[role]].sort()).toEqual(
        [...(ast.FLIPPED_ALIAS_KEYS[alias] ?? [])].sort(),
      )
    })
  })

  describe('roleOf', () => {
    it.each([
      ['loop', ast.forStatement(null, null, null, block)],
      ['loop', ast.whileStatement(ast.identifier('x'), block)],
      ['conditional', ast.ifStatement(ast.identifier('x'), block)],
      ['switch', choice],
      ['case', ast.switchCase(null, [])],
      ['function', arrow],
      ['function', ast.functionDeclaration(ast.identifier('f'), [], block)],
    ] as const)('should classify a %s node', (role, node) => {
      expect(roleOf(node)).toBe(role)
    })

    it('should return undefined for nodes without a role', () => {
      expect(roleOf(ast.identifier('x'))).toBeUndefined()
      expect(roleOf(block)).toBeUndefined()
    })
  })

  describe('childrenOf', () => {
    it('should count the cases of a switch statement', () => {
      expect(childrenOf(choice, 'case')).toBe(2)
    })

    it('should count children in scalar fields and ignore other roles', () => {
      const nested = ast.ifStatement(
        ast.identifier('x'),
        ast.whileStatement(ast.identifier('y'), block),
      )
      expect(childrenOf(nested, 'loop')).toBe(1)
      expect(childrenOf(nested, 'case')).toBe(0)
      expect(childrenOf(choice, 'loop')).toBe(0)
    })
  })

  describe('functionOf', () => {
    it('should return function nodes unchanged', () => {
      expect(functionOf(arrow)).toBe(arrow)
    })

    it('should return undefined for other nodes', () => {
      expect(functionOf(choice)).toBeUndefined()
    })
  })
})
