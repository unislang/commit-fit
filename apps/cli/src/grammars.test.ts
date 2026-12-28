/** @file Test once-per-process grammar loading for languages that Babel does not parse. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defaults } from '@commit-fit/domain'
import { bundled, grammarLoader, loadGrammars, locator } from './grammars.js'

describe('grammars.ts', () => {
  const policy = defaults.analysis.complexity
  const scripts = {
    ...policy,
    languages: policy.languages.filter(
      (rule) => rule.syntax !== 'python' && rule.syntax !== 'go',
    ),
  }

  /**
   * Fake the tree-sitter loader with a fixed snapshot.
   * @returns The loader and its snapshot function.
   */
  function fake() {
    const snapshot = vi.fn(() => ({
      scores: new Map([['f', 2]]),
      shape: { measurements: new Map() },
    }))
    const load = vi.fn(() => Promise.resolve({ snapshot }))
    return { load, snapshot }
  }

  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('bundled', () => {
    it('should place a grammar file beside the module', () => {
      const path = bundled({ package: 'tree-sitter-python', file: 'x.wasm' })
      expect(path.replaceAll('\\', '/')).toMatch(/\/apps\/cli\/src\/x\.wasm$/)
    })
  })

  describe('locator', () => {
    it('should use the release files when they sit beside the bundle', () => {
      const exists = vi.fn(() => true)
      expect(locator(exists)).toBe(bundled)
      expect(exists).toHaveBeenCalledExactlyOnceWith(
        bundled({ package: 'web-tree-sitter', file: 'web-tree-sitter.wasm' }),
      )
    })

    it('should fall back to installed packages when running from source', () => {
      expect(locator(() => false)).toBeUndefined()
    })
  })

  describe('grammarLoader', () => {
    it('should load nothing when every language is parsed by Babel', async () => {
      const { load } = fake()
      expect(await grammarLoader(load)(scripts)).toBeUndefined()
      expect(load).toHaveBeenCalledTimes(0)
    })

    it('should load each grammar set once and score through it', async () => {
      const { load, snapshot } = fake()
      const loadOnce = grammarLoader(load)
      const first = await loadOnce(policy)
      const second = await loadOnce({ ...policy, warnIncrease: 9 })
      expect(load).toHaveBeenCalledExactlyOnceWith({
        syntaxes: ['go', 'python'],
        locate: undefined,
      })
      expect(second).toBe(first)
      expect(first?.('def f(): pass', 'python', policy).scores).toEqual(
        new Map([['f', 2]]),
      )
      expect(snapshot).toHaveBeenCalledExactlyOnceWith(
        'def f(): pass',
        'python',
        policy.documentation,
      )
    })
  })

  describe('grammarLoader when measurement is off', () => {
    it('should load nothing', async () => {
      const { load } = fake()
      expect(await grammarLoader(load)({ ...policy, enabled: false })).toBe(
        undefined,
      )
      expect(load).toHaveBeenCalledTimes(0)
    })
  })

  describe('loadGrammars', () => {
    it('should skip loading for a policy without grammar languages', async () => {
      expect(await loadGrammars(scripts)).toBeUndefined()
    })

    it('should import the parser and score Python from installed packages', async () => {
      const score = await loadGrammars(policy)
      expect(score?.('def f(a): pass', 'python', policy).scores).toEqual(
        new Map([['f', 1]]),
      )
    })

    it('should score Go from installed packages', async () => {
      const score = await loadGrammars(policy)
      expect(
        score?.('package p\nfunc f(a bool) { if a {} }', 'go', policy).scores,
      ).toEqual(new Map([['f', 2]]))
    })
  })
})
