/** @file Test printing pattern queries in tree-sitter query syntax. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { printQuery } from './pattern-query.js'
import { patterns } from './patterns.js'
import type {
  NodeQuery,
  SyntaxBinding,
  SyntaxLayout,
} from './pattern-schema.js'

describe('pattern-query.ts', () => {
  // Illustrative tree-sitter style names. This is not a verified grammar binding.
  const binding: SyntaxBinding = {
    function: ['function_declaration'],
    parameter: ['required_parameter'],
    loop: ['for_statement', 'while_statement'],
    conditional: ['if_statement'],
    switch: ['switch_statement'],
    case: ['switch_case'],
    documentation: ['comment'],
  }

  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('printQuery', () => {
    it.each([
      ['Switch Statements', '(switch_statement (switch_case)* @case) @switch'],
      [
        'Long Parameter List',
        '(function_declaration (required_parameter)* @parameter) @function',
      ],
      [
        'Missing function documentation',
        '(function_declaration (comment)? @documentation) @function',
      ],
      ['Long Method', '(function_declaration) @function'],
      ['Loop nesting', '[(for_statement) (while_statement)] @loop'],
    ] as const)('should print the %s query', (id, expected) => {
      expect(printQuery(patterns[id].signature.query, binding)).toBe(expected)
    })

    it('should repeat children inside each alternative and keep quantifiers', () => {
      const query: NodeQuery = {
        role: 'loop',
        quantifier: '+',
        children: [{ role: 'conditional', children: [{ role: 'switch' }] }],
      }
      expect(printQuery(query, binding)).toBe(
        '[(for_statement (if_statement (switch_statement))) (while_statement (if_statement (switch_statement)))]+',
      )
    })

    it.each([
      [
        'Switch Statements',
        '(switch_statement (switch_body (switch_case)* @case)?) @switch',
      ],
      [
        'Missing function documentation',
        '((comment)? @documentation . (function_declaration) @function)',
      ],
      ['Long Method', '(function_declaration) @function'],
    ] as const)('should place %s children by the layout', (id, expected) => {
      const layout: SyntaxLayout = {
        case: { via: 'switch_body' },
        documentation: { preceding: true },
      }
      expect(printQuery(patterns[id].signature.query, binding, layout)).toBe(
        expected,
      )
    })

    it('should keep a wrapper required when its child is required', () => {
      const query: NodeQuery = {
        role: 'switch',
        children: [{ role: 'case', quantifier: '+' }],
      }
      expect(printQuery(query, binding, { case: { via: 'switch_body' } })).toBe(
        '(switch_statement (switch_body (switch_case)+))',
      )
    })

    it.each([[{}], [{ loop: [] }]])(
      'should reject a role without node types in %j',
      (partial: SyntaxBinding) => {
        expect(() => printQuery({ role: 'loop' }, partial)).toThrow(
          'The binding has no node type for the loop role',
        )
      },
    )
  })
})
