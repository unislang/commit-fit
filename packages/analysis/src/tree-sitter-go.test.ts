/** @file Test the Go grammar description against the real tree-sitter Go grammar. */

import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import {
  continuesGoChain,
  goLabel,
  goLanguage,
  goParameters,
} from './tree-sitter-go.js'
import { grammarSession, last } from './tree-sitter.fixtures.js'

describe('tree-sitter-go.ts', () => {
  const { open, parse, close } = grammarSession('go', 'package p\n')

  beforeAll(open)
  afterAll(close)
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('goParameters', () => {
    it.each([
      ['func f(a, b int, c string) {}', 'function_declaration', 3],
      ['func f(format string, args ...any) {}', 'function_declaration', 2],
      ['func f(int, string) {}', 'function_declaration', 2],
      ['func f() (n int, err error) { return }', 'function_declaration', 0],
      ['func (s *S) m(a int) {}', 'method_declaration', 1],
      ['var g = func(a, b int) {}', 'func_literal', 2],
    ])(
      'should count the parameters a caller passes in %j',
      (source, type, count) => {
        expect(goParameters(last(parse(source), type))).toHaveLength(count)
      },
    )
  })

  describe('goLabel', () => {
    it.each([
      ['func run() {}', 'function_declaration', 'run'],
      [
        'func (s *S) Close() error { return nil }',
        'method_declaration',
        'Close',
      ],
      ['func f() { run := func() {} }', 'func_literal', 'run'],
      ['func f() { a, run := 1, func() {} }', 'func_literal', 'run'],
      ['func f() { var run func(); run = func() {} }', 'func_literal', 'run'],
      ['var run = func() {}', 'func_literal', 'run'],
      ['func f() { go func() {}() }', 'func_literal', '(anonymous)'],
      ['func f() { m[k] = func() {} }', 'func_literal', '(anonymous)'],
      ['func f() { x := g(func() {}) }', 'func_literal', '(anonymous)'],
      ['func f() func() { return func() {} }', 'func_literal', '(anonymous)'],
    ])('should label %j', (source, type, label) => {
      expect(goLabel(last(parse(source), type))).toBe(label)
    })
  })

  describe('continuesGoChain', () => {
    it.each([
      ['if a {} else if b {}', true],
      ['if a {} else { if b {} }', false],
      ['if a { if b {} }', false],
      ['if b {}', false],
    ])(
      'should tell whether the last if in %j continues a chain',
      (body, expected) => {
        const node = last(parse('func f() { ' + body + ' }'), 'if_statement')
        expect(continuesGoChain(node)).toBe(expected)
      },
    )
  })

  describe('goLanguage', () => {
    it('should not measure documentation', () => {
      expect(goLanguage.contract).toBeUndefined()
      expect(goLanguage.binding.documentation).toBeUndefined()
    })

    it('should not treat select as a switch', () => {
      expect(goLanguage.binding.switch).not.toContain('select_statement')
      expect(goLanguage.decisions).toContain('communication_case')
    })
  })
})
