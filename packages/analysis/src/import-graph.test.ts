/** @file Verify bounded graph construction, alias resolution and incomplete evidence. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { defaults } from '@commit-fit/domain'
import { importGraph } from './import-graph.js'

describe('import-graph.ts', () => {
  /**
   * Parse a synthetic committed tree with small batches and an unavailable blob.
   * @param files - Tracked bodies keyed by Git path.
   * @param aliases - Explicit import targets.
   * @returns Dependency graph from the in-memory snapshot.
   */
  function graph(
    files: Record<string, string>,
    aliases: Record<string, string> = {},
  ) {
    const sources = new Map(
      Object.entries(files).map(([path, after]) => [path, { after }]),
    )
    const tree = Array.from(sources, ([path, f]) => ({
      path,
      bytes: f.after.length,
    }))
    sources.delete('lost.ts')
    return importGraph(
      tree,
      (batch) => {
        expect(batch.length).toBeLessThanOrEqual(2)
        return new Map(
          batch.flatMap((p) =>
            sources.has(p) ? [[p, { after: String(files[p]) }]] : [],
          ),
        )
      },
      {
        ...defaults.analysis,
        importAliases: aliases,
        complexity: {
          ...defaults.analysis.complexity,
          batchFiles: 2,
          maxBytes: 500,
        },
      },
    )
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('importGraph', () => {
    it('should trace conditional exports independently by request kind', () => {
      const g = graph({
        'pkg/package.json': JSON.stringify({
          name: 'dual',
          exports: { '.': { import: './esm.js', require: './classic.cjs' } },
        }),
        'pkg/esm.js': '',
        'pkg/classic.cjs': '',
        'module.js': "export * from 'dual'",
        'legacy.test.cjs': "require('dual')",
        'mixed.ts': "import('dual');require('dual');require('dual')",
      })
      expect(g.consumers.get('pkg/esm.js')).toEqual(
        new Set(['module.js', 'mixed.ts']),
      )
      expect(g.consumers.get('pkg/classic.cjs')).toEqual(
        new Set(['legacy.test.cjs', 'mixed.ts']),
      )
      expect(g.diagnostics.unresolved).toEqual([])
    })
    it('should resolve default and node conditions in order and reject blocked entries', () => {
      const g = graph({
        'pkg/package.json': JSON.stringify({
          name: 'pkg',
          exports: { node: { default: './ok.ts', import: './wrong.ts' } },
        }),
        'pkg/ok.ts': '',
        'pkg/wrong.ts': '',
        'unavailable/package.json': JSON.stringify({
          name: 'blocked',
          exports: { '.': null },
        }),
        'main.js': "import 'pkg';require('blocked')",
      })
      expect(g.dependencies.get('main.js')).toEqual(new Set(['pkg/ok.ts']))
      expect(g.diagnostics.unresolved).toEqual([
        { path: 'main.js', specifier: 'blocked' },
      ])
    })
    it('should not guess an entry when the export condition is unavailable', () => {
      const g = graph({
        'pkg/package.json': JSON.stringify({
          name: 'esm',
          exports: { import: './entry.js' },
        }),
        'pkg/index.js': '',
        'pkg/entry.js': '',
        'main.cjs': "require('esm')",
      })
      expect(g.dependencies.get('main.cjs')).toEqual(new Set())
      expect(g.diagnostics.unresolved).toEqual([
        { path: 'main.cjs', specifier: 'esm' },
      ])
    })
    it('should resolve workspace exports, aliases, barrels, directories and literal runtime calls', () => {
      const g = graph(
        {
          'core/package.json':
            '{"name":"@sample/core","exports":{".":{"import":"./lib/index.js","require":"./lib/index.js"}}}',
          'core/lib/index.ts':
            "export * from './parse.js'; export {foo} from './foo'; export const x=1",
          'core/lib/parse.ts': '',
          'core/lib/foo/index.js': '',
          'ui/package.json': '{"name":"ui","main":"index.cjs"}',
          'ui/index.cts':
            "require('@sample/core'); import('./view.jsx'); require(computed)",
          'ui/view.tsx': 'export const x = <div/>',
          'app/main.mts':
            "import 'ui'; import 'external'; import {foo,type T} from '@/core'; void import('./util.mjs')",
          'app/util.mts': '',
          'tests/it.ts': "import '../app/main.mts'",
        },
        { '@/core': 'core/lib/index.ts' },
      )
      expect(g.tests).toEqual(new Set(['tests/it.ts']))
      expect(g.dependencies.get('core/lib/index.ts')).toEqual(
        new Set(['core/lib/parse.ts', 'core/lib/foo/index.js']),
      )
      expect(g.dependencies.get('ui/index.cts')).toEqual(
        new Set(['core/lib/index.ts', 'ui/view.tsx']),
      )
      expect(g.consumers.get('core/lib/index.ts')).toEqual(
        new Set(['ui/index.cts', 'app/main.mts']),
      )
      expect(g.diagnostics).toEqual({
        parsed: 8,
        skipped: [],
        unresolved: [],
        computed: 1,
        inferred: [],
      })
    })
    it('should count uncertainty without inventing edges to type-only, duplicate or broken targets', () => {
      const g = graph({
        'one/package.json': '{"name":"core","module":"./dist/index.js"}',
        'one/src/index.ts': '',
        'two/package.json': '{"name":"core"}',
        'two/index.ts': '',
        'other/package.json': '{"name":"missing"}',
        'package.json': '{}',
        'bad/package.json': '{',
        'invalid/package.json': '{"name":42}',
        'demo.test.ts':
          "import type {T} from './value'; import {type X} from './value'; export type {Y} from './value'; export {type Z} from './value'; export type * from './value'",
        'spec/index.ts':
          "import 'core';import 'missing';import './none';import '../bad'; import x from '../value'",
        'value.ts': '',
        'lost.ts': '',
        'bad.ts': '#!\nconst =',
        'huge.js': ' '.repeat(501),
        'skip.d.ts': '',
        'odd\npath.ts': '',
        'main.py': '',
      })
      expect(g.dependencies.get('demo.test.ts')?.size).toBe(0)
      expect(g.dependencies.get('spec/index.ts')).toEqual(new Set(['value.ts']))
      expect(g.diagnostics.inferred).toEqual([
        'one/src/index.ts',
        'two/index.ts',
      ])
      expect(new Set(g.diagnostics.skipped)).toEqual(
        new Set([
          'bad/package.json',
          'invalid/package.json',
          'lost.ts',
          'bad.ts',
          'huge.js',
          'skip.d.ts',
          'odd\npath.ts',
        ]),
      )
      expect(g.diagnostics.unresolved.map((r) => r.specifier)).toEqual([
        'core',
        'missing',
        './none',
        '../bad',
      ])
    })
    it('should reject invalid batch sizes before reading Git', () => {
      expect(() =>
        importGraph([], () => new Map(), {
          ...defaults.analysis,
          complexity: { ...defaults.analysis.complexity, batchFiles: 0 },
        }),
      ).toThrow('batch size')
    })
  })
})
