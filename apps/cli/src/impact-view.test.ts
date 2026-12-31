/** @file Check terminal and Mermaid output on large and untrusted paths. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import {
  changeImpact,
  CoverageStatus,
  importGraph,
  type ImpactModule,
} from '@commit-fit/analysis'
import { defaults } from '@commit-fit/domain'
import { diagram, describeImpact } from './impact-view.js'

describe('impact-view.ts', () => {
  const root = 'rich"]<tag>.ts'

  const names = [
    root,
    ...Array.from({ length: 35 }, (_, i) => `${i.toString()}.ts`),
  ]

  const graph = importGraph(
    names.map((path) => ({ path, bytes: 40 })),
    (paths) =>
      new Map(
        paths.map((path) => [
          path,
          { after: path === root ? '' : `import './${root}'` },
        ]),
      ),
    defaults.analysis,
  )

  const impact = changeImpact(
    graph,
    [{ path: root, ranges: [] }],
    new Map([
      ['34.ts', new Map([[1, 0]])],
      ['1.ts', new Map([[1, 1]])],
    ]),
  )

  /**
   * Narrow the impact to its first module and describe how a test reaches it.
   * @param change - Fields that replace those of the first module.
   * @returns Impact holding only the changed module.
   */
  function firstModule(change: Partial<ImpactModule>) {
    return {
      ...impact,
      modules: impact.modules.slice(0, 1).map((row) => ({ ...row, ...change })),
    }
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('describeImpact', () => {
    it('should bound output, sanitize graph labels and prioritize measured misses', () => {
      const text = describeImpact(impact)
      expect(text.split('\n').slice(0, 4)).toEqual([
        '1 changed source · 35 direct consumers · 0 indirect',
        '0 candidate tests · 0 edited · 0 test edits outside these paths',
        '36 without a test path · 34 with unknown coverage',
        '1 file with zero hits or missed additions · 0/0 instrumented added lines executed',
      ])
      expect(text.split('\n')[6]).toContain('Zero executed lines')
      expect(text.split('\n')).toHaveLength(17)
      expect(text).toContain('1/1 lines')
      expect(text).toContain('Repository imports · 0 cyclic groups')
      expect(
        describeImpact({
          ...impact,
          architecture: { ...impact.architecture, folderLocality: null },
        }),
      ).toContain('No local edges')
      const flow = diagram(impact)
      expect(flow).toContain('6 more files in JSON')
      expect(flow).not.toContain('style ')
      expect(
        diagram({ ...impact, modules: impact.modules.slice(-1) }),
      ).toContain('style n0 ')
      expect(flow).toContain('n0 --> n1')
      expect(flow).not.toContain('<tag>')
      expect(diagram(changeImpact(graph, [], new Map()))).toContain(
        'No changed source',
      )
    })
    it('should count every module while keeping the diagram in dependency order and terminal output bounded', () => {
      const modules = impact.modules.map((row, index) => ({
        ...row,
        distance: index === 0 ? 0 : 2,
        via: index === 0 ? null : 'bridge.test.ts',
        coverage: {
          status: CoverageStatus.Zero as const,
          covered: 0,
          total: 1,
          added: 1,
          missedAdded: [1],
        },
      }))
      const result = {
        ...impact,
        modules,
        tests: [
          { path: 'bridge.test.ts', via: root, distance: 1, changed: true },
        ],
      }
      const text = describeImpact(result)
      expect(text).toContain(
        '1 changed source · 0 direct consumers · 35 indirect',
      )
      expect(text).toContain(
        '36 files with zero hits or missed additions · 0/36 instrumented added lines executed',
      )
      expect(text.match(/Missed added lines/g)).toHaveLength(10)
      const flow = diagram(result)
      expect(flow).toContain('n1["Candidate test · bridge.test.ts"]')
      expect(flow).toContain('n1 --> n2')
      expect(flow).toContain('7 more files in JSON')
      expect(flow).not.toContain('undefined')
    })
  })

  describe('diagram', () => {
    it('should include test candidates and missed additions in both renderers', () => {
      const r = {
        ...firstModule({
          testVia: 'ui.test.ts',
          coverage: {
            status: CoverageStatus.Partial as const,
            total: 2,
            covered: 1,
            missedAdded: [7],
            added: 1,
          },
        }),
        tests: [{ path: 'ui.test.ts', distance: 1, via: root, changed: true }],
      }
      expect(diagram(r)).toContain('style n0 ')
      expect(describeImpact(r)).toContain(
        '0/1 instrumented added lines executed',
      )
      for (const output of [describeImpact(r), diagram(r)]) {
        expect(output).toContain('Missed added lines 7')
        expect(output).toContain('Candidate test')
      }
    })
    it('should retain both ends of long paths and distinguish unmeasured test links', () => {
      const long = `src/${'nested/'.repeat(14)}reader.ts`
      const r = firstModule({ path: long, testVia: 'reader.test.ts' })
      expect(describeImpact(r)).toContain(
        'No line coverage matched this scope.',
      )
      expect(diagram(r)).toContain('Test path · coverage unknown · src/')
      expect(diagram(r)).toMatch(/….*reader\.ts/)
      expect(describeImpact(r)).toContain(long)
    })
  })
})
