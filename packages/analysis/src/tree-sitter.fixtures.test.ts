/** @file Test the shared grammar session and node lookups against the real Go grammar. */

import {
  afterAll,
  afterEach,
  beforeAll,
  onTestFinished,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import { first, grammarSession, last } from './tree-sitter.fixtures.js'

describe('tree-sitter.fixtures.ts', () => {
  const go = grammarSession('go', 'package p\n')

  beforeAll(go.open)
  afterAll(go.close)
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('grammarSession', () => {
    it('should parse source after the preamble', () => {
      const root = go.parse('func f() {}')
      expect(root.type).toBe('source_file')
      expect(root.hasError).toBe(false)
      expect(root.text).toBe('package p\nfunc f() {}')
    })

    it('should parse source as given without a preamble', async (t) => {
      const plain = grammarSession('go')
      t.onTestFinished(plain.close)
      await plain.open()
      expect(plain.parse('package q').text).toBe('package q')
    })

    it('should release the earlier parser and its trees when opened again', async (t) => {
      const session = grammarSession('go')
      t.onTestFinished(session.close)
      await session.open()
      const release = vi.spyOn(session.parse('package q').tree, 'delete')
      await session.open()
      expect(release).toHaveBeenCalledExactlyOnceWith()
      expect(session.parse('package r').text).toBe('package r')
    })

    it('should refuse to parse before the grammar is open', () => {
      const unopened = grammarSession('go')
      expect(() => unopened.parse('package q')).toThrow('No tree')
      expect(() => {
        unopened.close()
      }).not.toThrow()
    })

    it('should release each parsed tree once and stop parsing when closed', async () => {
      const session = grammarSession('go')
      await session.open()
      const release = vi.spyOn(session.parse('package q').tree, 'delete')
      session.close()
      session.close()
      expect(release).toHaveBeenCalledTimes(1)
      expect(release).toHaveBeenCalledWith()
      expect(() => session.parse('package q')).toThrow('No tree')
    })

    it.each([
      ['python', 'def f(): pass', 'module'],
      ['typescript', 'function f() {}', 'program'],
    ] as const)('should load the %s grammar', async (grammar, source, type) => {
      const session = grammarSession(grammar)
      onTestFinished(session.close)
      await session.open()
      const root = session.parse(source)
      expect(root.type).toBe(type)
      expect(root.hasError).toBe(false)
    })
  })

  describe('first', () => {
    it('should find the first node of a type in document order', () => {
      const root = go.parse('func f() {}\nfunc g() {}')
      expect(first(root, 'function_declaration').text).toBe('func f() {}')
    })

    it('should throw when no node has the type', () => {
      expect(() => first(go.parse('func f() {}'), 'if_statement')).toThrow(
        'No if_statement',
      )
    })
  })

  describe('last', () => {
    it('should find the last named node of a type, skipping keywords', () => {
      const root = go.parse('func f() {}\nfunc g() {}')
      const declaration = last(root, 'function_declaration')
      expect(declaration.text).toBe('func g() {}')
      expect(declaration.isNamed).toBe(true)
    })

    it('should throw when only a keyword has the type', () => {
      expect(() => last(go.parse('var x = 1'), 'var')).toThrow('No var')
    })
  })
})
