/** @file Test workspace entry resolution, emit-extension matching and aliases. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ScriptSyntax } from '@commit-fit/domain'
import {
  addAliases,
  locate,
  manifest,
  workspace,
  type Manifest,
  type Targets,
} from './import-graph-targets.js'

describe('import-graph-targets.ts', () => {
  /**
   * Index tracked module paths as TypeScript sources.
   * @param paths - Repository paths.
   * @returns Source lookup for the resolver.
   */
  function sources(...paths: string[]) {
    return new Map(paths.map((path): [string, ScriptSyntax] => [path, 'ts']))
  }

  /**
   * Resolve a single package placed in the `pkg` folder.
   * @param pkg - Manifest fields under test.
   * @param paths - Tracked module paths.
   * @returns Workspace targets and inferred entries.
   */
  function resolve(pkg: Manifest, ...paths: string[]) {
    return workspace(new Map([['pkg/package.json', pkg]]), sources(...paths))
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('manifest', () => {
    it('should accept entry fields and reject a non-text name', () => {
      expect(manifest.parse({ name: 'a', main: 'index.js' })).toEqual({
        name: 'a',
        main: 'index.js',
      })
      expect(manifest.safeParse({ name: 42 }).success).toBe(false)
    })
  })

  describe('locate', () => {
    it.each([
      ['a.ts', ['a.ts'], 'a.ts'],
      ['a.js', ['a.ts'], 'a.ts'],
      ['a.mjs', ['a.mts'], 'a.mts'],
      ['a.jsx', ['a.tsx'], 'a.tsx'],
      ['a.js', ['a.tsx'], 'a.tsx'],
      ['a', ['a.cjs'], 'a.cjs'],
      ['a', ['a/index.ts'], 'a/index.ts'],
      ['a', ['b.ts'], undefined],
    ])('should match %s among %j', (path, tracked, expected) => {
      expect(locate(path, sources(...tracked))).toBe(expected)
    })
  })

  describe('workspace', () => {
    it('should follow conditional exports independently by request kind', () => {
      const found = resolve(
        {
          name: 'dual',
          exports: { '.': { import: './esm.js', require: './classic.cjs' } },
        },
        'pkg/esm.js',
        'pkg/classic.cjs',
      )
      expect(found.targets.get('dual')).toEqual({
        import: 'pkg/esm.js',
        require: 'pkg/classic.cjs',
      })
      expect(found.inferred).toEqual([])
    })

    it.each([
      [{ '.': null }],
      [{ import: 42 }],
      [{ browser: './index.js' }],
      [7],
    ])('should not guess an entry for unsupported exports %j', (exports) => {
      const found = resolve({ name: 'blocked', exports }, 'pkg/index.ts')
      expect(found.targets.get('blocked')).toEqual({
        import: undefined,
        require: undefined,
      })
      expect(found.inferred).toEqual([])
    })

    it('should prefer module for imports and main for requires', () => {
      const found = resolve(
        { name: 'legacy', module: './esm.js', main: './main.js' },
        'pkg/esm.ts',
        'pkg/main.ts',
      )
      expect(found.targets.get('legacy')).toEqual({
        import: 'pkg/esm.ts',
        require: 'pkg/main.ts',
      })
    })

    it('should infer a source index when the declared entry is not tracked', () => {
      const found = resolve(
        { name: 'built', main: './dist/index.js' },
        'pkg/src/index.ts',
      )
      expect(found.targets.get('built')).toEqual({
        import: 'pkg/src/index.ts',
        require: 'pkg/src/index.ts',
      })
      expect(found.inferred).toEqual(['pkg/src/index.ts'])
    })

    it('should skip unnamed manifests and mark duplicate names ambiguous', () => {
      const found = workspace(
        new Map<string, Manifest>([
          ['package.json', {}],
          ['one/package.json', { name: 'core' }],
          ['two/package.json', { name: 'core' }],
        ]),
        sources('one/index.ts', 'two/index.ts'),
      )
      expect([...found.targets]).toEqual([['core', undefined]])
      expect(found.inferred).toEqual(['one/index.ts', 'two/index.ts'])
    })
  })

  describe('addAliases', () => {
    it('should point both request kinds at the normalized alias target', () => {
      const targets = new Map<string, Targets | undefined>()
      addAliases(
        targets,
        { '@/core': './core/index.js', '@/gone': 'missing' },
        sources('core/index.ts'),
      )
      expect([...targets]).toEqual([
        ['@/core', { import: 'core/index.ts', require: 'core/index.ts' }],
        ['@/gone', { import: undefined, require: undefined }],
      ])
    })
  })
})
