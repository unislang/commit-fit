/** @file Test the Python grammar description against the real tree-sitter Python grammar. */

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
  hasReceiver,
  pythonLabel,
  pythonLanguage,
  pythonParameters,
} from './tree-sitter-python.js'
import { grammarSession, last } from './tree-sitter.fixtures.js'

describe('tree-sitter-python.ts', () => {
  const { open, parse, close } = grammarSession('python')

  beforeAll(open)
  afterAll(close)
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('hasReceiver', () => {
    it.each([
      ['class K:\n  def m(self): pass', true],
      ['class K:\n  @classmethod\n  def m(cls): pass', true],
      ['class K:\n  @staticmethod\n  def m(a): pass', false],
      ['def f(self): pass', false],
      ['def outer():\n  def inner(self): pass', false],
    ])('should report whether %j has a receiver', (source, expected) => {
      expect(hasReceiver(last(parse(source), 'function_definition'))).toBe(
        expected,
      )
    })
  })

  describe('pythonParameters', () => {
    it.each([
      ['def f(a, /, b, *, c, d: int = 2, *args, **kw): pass', 6],
      ['class K:\n  def m(self, a, b): pass', 2],
      ['def f(): pass', 0],
      ['def f(a,  # note\n      b): pass', 2],
      ['def run() -> int: pass', 0],
    ])('should count the parameters a caller passes in %j', (source, count) => {
      const fn = last(parse(source), 'function_definition')
      expect(pythonParameters(fn)).toHaveLength(count)
    })
  })

  describe('pythonLabel', () => {
    it.each([
      ['def run(): pass', 'run'],
      ['def run() -> int: pass', 'run'],
      ['class K:\n  @property\n  def size(self) -> int: pass', 'size'],
    ])('should label %j by its name', (source, label) => {
      const fn = last(parse(source), 'function_definition')
      expect(pythonLabel(fn)).toBe(label)
    })
  })

  describe('pythonLanguage', () => {
    it.each([
      ['match a:\n  case _: pass', false],
      ['match a:\n  case _ if b: pass', true],
      ['match a:\n  case 1 | 2: pass', true],
      ['match a:\n  case [_, _]: pass', true],
    ])('should decide whether the case in %j adds a path', (source, adds) => {
      expect(pythonLanguage.decides?.(last(parse(source), 'case_clause'))).toBe(
        adds,
      )
    })

    it('should treat other decision nodes as paths', () => {
      expect(
        pythonLanguage.decides?.(last(parse('if a: pass'), 'if_statement')),
      ).toBe(true)
    })

    it('should not measure documentation', () => {
      expect(pythonLanguage.contract).toBeUndefined()
      expect(pythonLanguage.binding.documentation).toBeUndefined()
    })
  })
})
