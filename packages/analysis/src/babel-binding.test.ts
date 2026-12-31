/** @file Test the Babel binding for language-neutral syntax roles. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as ast from '@babel/types'
import { parse } from '@babel/parser'
import { ok as assertFixture } from 'node:assert/strict'
import {
  babelAdapter,
  babelBinding,
  childrenOf,
  functionLabel,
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

    it('should classify an if in the else position of another if as a branch', () => {
      const branch = ast.ifStatement(ast.identifier('y'), block)
      const head = ast.ifStatement(ast.identifier('x'), block, branch)
      expect(roleOf(branch, [{ node: head }])).toBe('branch')
      expect(roleOf(head, [{ node: block }])).toBe('conditional')
    })

    it('should keep an if in the consequent of another if as a conditional', () => {
      const inner = ast.ifStatement(ast.identifier('y'), block)
      const outer = ast.ifStatement(ast.identifier('x'), inner)
      expect(roleOf(inner, [{ node: outer }])).toBe('conditional')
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

    it.each([
      [ast.ifStatement(ast.identifier('x'), block), 0],
      [ast.ifStatement(ast.identifier('x'), block, block), 0],
      [
        ast.ifStatement(
          ast.identifier('x'),
          block,
          ast.ifStatement(
            ast.identifier('y'),
            block,
            ast.ifStatement(ast.identifier('z'), block, block),
          ),
        ),
        2,
      ],
      [choice, 0],
    ] as const)('should count the else-if chain of case %#', (node, count) => {
      expect(childrenOf(node, 'branch')).toBe(count)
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

    it('should count no branches on nodes that are not conditionals', () => {
      expect(childrenOf(choice, 'branch')).toBe(0)
    })
  })

  describe('functionLabel', () => {
    const fn = ast.functionExpression(null, [], block)
    const named = ast.functionDeclaration(ast.identifier('run'), [], block)
    const method = ast.classMethod('method', ast.identifier('m'), [], block)
    const variable = ast.variableDeclarator(ast.identifier('handler'), fn)
    const pattern = ast.variableDeclarator(ast.objectPattern([]), fn)
    const quoted = ast.classMethod('method', ast.stringLiteral('m'), [], block)

    it.each([
      ['its own identifier', named, undefined, 'run'],
      ['its method key', method, undefined, 'm'],
      ['the variable it initializes', fn, variable, 'handler'],
      ['a destructured variable', fn, pattern, '(anonymous)'],
      [
        'a method key that is not an identifier',
        quoted,
        undefined,
        '(anonymous)',
      ],
      ['no parent', arrow, undefined, '(anonymous)'],
    ] as const)('should name a function from %s', (_, node, parent, label) => {
      expect(functionLabel(node, parent)).toBe(label)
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

  describe('childrenOf parameters', () => {
    it('should count runtime parameters and skip a this annotation', () => {
      const [statement] = parse('function f(this: T, a, b) {}', {
        plugins: ['typescript'],
      }).program.body
      expect(statement && childrenOf(statement, 'parameter')).toBe(2)
    })

    it('should count no parameters on other nodes', () => {
      expect(childrenOf(choice, 'parameter')).toBe(0)
    })
  })

  describe('babelAdapter', () => {
    const adapter = babelAdapter('named')
    const [declaration] = parse('/** Run. */\nfunction f() { return 1 }')
      .program.body

    it('should report Babel source locations as line spans', () => {
      expect(declaration && adapter.lines(declaration)).toBe(declaration?.loc)
      expect(adapter.lines(block)).toBeUndefined()
    })

    it('should read no contract from nodes that are not functions', () => {
      expect(adapter.contract(choice, [])).toBeUndefined()
    })

    /**
     * Read the contract of the documented fixture function.
     * @returns Contract of the parsed declaration.
     * @throws When the fixture did not parse to a function.
     */
    function fixtureContract() {
      assertFixture(declaration, 'missing declaration')
      const contract = adapter.contract(declaration, [])
      assertFixture(contract, 'missing contract')
      return contract
    }

    it('should collect missing documentation as the function is observed', () => {
      const contract = fixtureContract()
      const [ret] = parse('return 1', { allowReturnOutsideFunction: true })
        .program.body
      assertFixture(ret, 'missing return statement')
      expect(contract.missing('documentation')).toEqual(new Set())
      contract.observe(ret)
      expect(contract.missing('documentation')).toEqual(new Set(['@returns']))
    })

    it('should reject missing elements for roles other than documentation', () => {
      const contract = fixtureContract()
      expect(() => contract.missing('case')).toThrow(
        'The Babel binding measures missing documentation only',
      )
    })
  })
})
