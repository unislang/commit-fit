/** @file Exercise multi-source impact and test reachability on cycles and unrelated edits. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { defaults } from '@commit-fit/domain'
import { importGraph } from './import-graph.js'
import { changeImpact } from './impact.js'
import { CoverageStatus } from './line-coverage.js'

describe('impact.ts', () => {
  const files = new Map([
    ['core.ts', "import './barrel'"],
    ['barrel.ts', "export * from './core'"],
    ['app.ts', "import './barrel';import './other'"],
    ['orphan.ts', "import './core'"],
    ['app.test.ts', "import './app'; import './unrelated'"],
    ['other.ts', ''],
    ['unrelated.ts', ''],
    ['outside.test.ts', "import './unrelated'"],
  ])

  const graph = importGraph(
    Array.from(files.keys(), (path) => ({ path, bytes: 30 })),
    (batch) => new Map(batch.map((p) => [p, { after: String(files.get(p)) }])),
    defaults.analysis,
  )

  const changes = ['core.ts', 'other.ts', 'outside.test.ts', 'removed.ts'].map(
    (path) => ({ path, ranges: [] }),
  )

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('changeImpact', () => {
    it('should keep the shortest cause and traces independent routes to downstream tests', () => {
      const r = changeImpact(graph, changes, new Map())
      expect(r.modules.map((m) => [m.path, m.distance, m.testVia])).toEqual([
        ['core.ts', 0, 'barrel.ts'],
        ['other.ts', 0, 'app.ts'],
        ['barrel.ts', 1, 'app.ts'],
        ['orphan.ts', 1, null],
        ['app.ts', 1, 'app.test.ts'],
      ])
      expect(r.tests).toEqual([
        { path: 'app.test.ts', distance: 2, via: 'app.ts', changed: false },
      ])
      expect(r.consumers['core.ts']).toEqual(['barrel.ts', 'orphan.ts'])
      expect(r.consumers['barrel.ts']).toEqual(['core.ts', 'app.ts'])
      expect(r.unassessed).toEqual(['removed.ts'])
      expect(r.outsideTests).toEqual(['outside.test.ts'])
    })
    it('should isolate the selected source and its transitive consumers', () => {
      const r = changeImpact(
        graph,
        [...changes, { path: 'app.test.ts', ranges: [] }],
        new Map([['app.ts', new Map([[1, 0]])]]),
        'core.ts',
      )
      expect(r.modules.find((m) => m.path === 'app.ts')).toMatchObject({
        distance: 2,
        coverage: { status: CoverageStatus.Zero },
      })
      expect(r.tests[0]).toMatchObject({ changed: true, distance: 3 })
      expect(() =>
        changeImpact(graph, changes, new Map(), 'outside.test.ts'),
      ).toThrow('changed')
      expect(changeImpact(graph, [], new Map()).modules).toEqual([])
    })
  })
})
