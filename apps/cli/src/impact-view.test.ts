/** @file Check terminal and Mermaid output on large and untrusted paths. */
import { expect, test } from 'vitest'
import { changeImpact, importGraph } from '@commit-fit/analysis'
import { defaults } from '@commit-fit/domain'
import { diagram, describeImpact } from './impact-view.js'

const root = 'rich"]<tag>.ts'
const names = [root, ...Array.from({ length: 35 }, (_, i) => String(i) + '.ts')]
const graph = importGraph(
  names.map((path) => ({ path, bytes: 40 })),
  (paths) =>
    new Map(
      paths.map((path) => [
        path,
        { after: path === root ? '' : "import './" + root + "'" },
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
test('bounds output, sanitizes graph labels and prioritizes measured misses', () => {
  const text = describeImpact(impact)
  expect(text).toContain('Zero executed lines')
  expect(text).toContain('1/1 lines')
  const flow = diagram(impact)
  expect(flow).toContain('6 more files in JSON')
  expect(flow).toContain('n0 --> n1')
  expect(flow).not.toContain('<tag>')
  expect(diagram(changeImpact(graph, [], new Map()))).toContain(
    'No changed source',
  )
})
test('includes test candidates and missed additions in both renderers', () => {
  const r = {
    ...impact,
    modules: impact.modules.slice(0, 1).map((row) => ({
      ...row,
      testVia: 'ui.test.ts',
      coverage: {
        status: 'partial',
        total: 2,
        covered: 1,
        missedAdded: [7],
        added: 1,
      },
    })),
    tests: [{ path: 'ui.test.ts', distance: 1, via: root, changed: true }],
  }
  for (const output of [describeImpact(r), diagram(r)]) {
    expect(output).toContain('Missed added lines 7')
    expect(output).toContain('Candidate test')
  }
})
test('retains both ends of long paths and distinguishes unmeasured test links', () => {
  const long = 'src/' + 'nested/'.repeat(14) + 'reader.ts'
  const r = {
    ...impact,
    modules: impact.modules
      .slice(0, 1)
      .map((row) => ({ ...row, path: long, testVia: 'reader.test.ts' })),
  }
  expect(diagram(r)).toContain('Test path · coverage unknown · src/')
  expect(diagram(r)).toMatch(/….*reader\.ts/)
  expect(describeImpact(r)).toContain(long)
})
