/** @file Test project discovery from one committed tree. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defaults } from '@commit-fit/domain'
import {
  discoveryRules,
  folder,
  inspectProjects,
  lineage,
  unique,
  type Context,
} from './inventory-projects.js'

describe('inventory-projects.ts', () => {
  const policy = defaults.analysis.discovery
  const rules = discoveryRules(policy)

  /**
   * Build an inspection context over an in-memory tree.
   * @param files - Manifest bodies keyed by Git path, undefined for an unavailable blob.
   * @returns Context whose reader serves the fixture.
   */
  function context(files: Record<string, string | undefined>): Context {
    const reader = {
      tree: vi.fn(() =>
        Object.keys(files).map((path) => ({ path, bytes: 10 })),
      ),
      sources: vi.fn((_revision: { id: string }, paths: string[]) => {
        const found = new Map<string, { after: string }>()
        for (const path of paths) {
          const after = files[path]
          if (after !== undefined) found.set(path, { after })
        }
        return found
      }),
    }
    return { reader, policy, rules }
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('folder', () => {
    it.each([
      ['a/b/c.ts', 'a/b'],
      ['c.ts', '.'],
    ])('should return the directory of %s', (path, expected) => {
      expect(folder(path)).toBe(expected)
    })
  })

  describe('lineage', () => {
    it('should list ancestors nearest first and end at the root', () => {
      expect(lineage('a/b')).toEqual(['a/b', 'a', '.'])
      expect(lineage('.')).toEqual(['.'])
    })
  })

  describe('unique', () => {
    it('should sort distinct labels without changing the input', () => {
      const input = ['b', 'a', 'b']
      expect(unique(input)).toEqual(['a', 'b'])
      expect(input).toEqual(['b', 'a', 'b'])
    })
  })

  describe('discoveryRules', () => {
    it('should classify languages, manifests and marker files', () => {
      expect(rules.languages('src/app.ts')).toEqual(['TypeScript'])
      expect(rules.manifests('web/package.json')).toEqual(['Node'])
      expect(rules.marker('web/package.json')).toBe(true)
      expect(rules.marker('src/app.ts')).toBe(false)
    })
  })

  describe('inspectProjects', () => {
    it('should inherit managers from the nearest marked directory and attach tools', () => {
      const fixture = context({
        'pnpm-lock.yaml': undefined,
        'web/package.json': '{"dependencies":{"demo":"1"}}',
        'web/tsconfig.json': undefined,
        Dockerfile: undefined,
      })
      const projects = inspectProjects(fixture, 'head')
      expect(fixture.reader.tree).toHaveBeenCalledExactlyOnceWith('head')
      expect(fixture.reader.sources).toHaveBeenCalledExactlyOnceWith(
        { id: 'head', parents: [] },
        ['web/package.json'],
      )
      expect(projects.get('web')).toEqual({
        root: 'web',
        ecosystems: ['Node'],
        managers: ['pnpm'],
        manifests: ['web/package.json'],
        tools: ['TypeScript'],
        libraries: ['demo'],
        unparsed: [],
      })
      expect([...projects.keys()]).toEqual(['web', '.'])
    })

    it('should prefer a declared package manager at the project root', () => {
      const fixture = context({
        'pnpm-lock.yaml': undefined,
        'web/package.json': '{"packageManager":"npm@10"}',
      })
      expect(inspectProjects(fixture, 'head').get('web')).toMatchObject({
        managers: ['npm'],
      })
    })

    it('should report invalid and unavailable manifests as unparsed', () => {
      const fixture = context({
        'a/package.json': '{',
        'b/package.json': undefined,
      })
      const projects = inspectProjects(fixture, 'head')
      expect(projects.get('a')).toMatchObject({ unparsed: ['a/package.json'] })
      expect(projects.get('b')).toMatchObject({ unparsed: ['b/package.json'] })
    })
  })
})
