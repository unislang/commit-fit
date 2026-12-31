/** @file Present bounded review cues and graph excerpts for terminal and Markdown readers. */
import {
  CoverageStatus,
  type changeImpact,
  type ImpactModule,
  type LineEvidence,
  type LinkedTest,
  type ModuleStructure,
} from '@commit-fit/analysis'

import {
  lines,
  count,
  ratio,
  row as summaryRow,
  transition,
  words,
} from './presentation.js'

type Impact = ReturnType<typeof changeImpact>
/** Counters for affected modules, their tests and their added-line coverage. */
type ImpactCounts = {
  changed: number
  direct: number
  unknown: number
  withoutTest: number
  gaps: number
  added: number
  missed: number
}
type Samples = {
  concerns: ImpactModule[]
  unlinked: ImpactModule[]
  others: ImpactModule[]
}
type MeasuredEvidence = Exclude<
  LineEvidence,
  { status: CoverageStatus.Unknown }
>
const sampleLimit = 10
const diagramLimit = 30

/**
 * Identify measured coverage gaps consistently across terminal and graph output.
 * @param coverage - Execution evidence for a single module.
 * @returns Whether the file has zero hits or a missed added line.
 */
function hasCoverageGap(coverage: LineEvidence) {
  return (
    coverage.status !== CoverageStatus.Unknown &&
    (coverage.status === CoverageStatus.Zero || coverage.missedAdded.length > 0)
  )
}

/**
 * Format measured misses before structural observations.
 * @param row - One source or downstream consumer.
 * @returns Review cue with measured lines or explicit uncertainty.
 */
function cue(row: ImpactModule) {
  const { coverage } = row
  const test = testLabel(row)
  if (coverage.status === CoverageStatus.Unknown)
    return summaryRow(test, 'coverage unknown')
  return (
    measuredGap(coverage) ??
    summaryRow(test, words(ratio(coverage.covered, coverage.total), 'lines'))
  )
}

/**
 * State whether static analysis found a test that reaches the module.
 * @param row - One source or downstream consumer.
 * @returns Label for the test evidence.
 */
function testLabel(row: ImpactModule) {
  return row.testVia ? 'Test path' : 'No test path found'
}

/**
 * Name the most specific measured gap of an instrumented module.
 * @param coverage - Execution evidence for a single instrumented module.
 * @returns Missed added lines, zero execution, or undefined without a gap.
 */
function measuredGap(coverage: MeasuredEvidence) {
  if (coverage.missedAdded.length)
    return `Missed added lines ${coverage.missedAdded.slice(0, 5).join(', ')}`
  if (coverage.status === CoverageStatus.Zero) return 'Zero executed lines'
  return undefined
}

/**
 * Retain the earliest examples in each priority group without storing every row.
 * @param samples - Bounded groups owned by the current summary.
 * @param row - Affected module in traversal order.
 * @param gap - Whether the module has a measured coverage gap.
 */
function sampleModule(samples: Samples, row: ImpactModule, gap: boolean) {
  const group = sampleGroup(samples, row, gap)
  if (group.length < sampleLimit) group.push(row)
}

/**
 * Choose the priority group of a module: gaps, then missing tests, then the rest.
 * @param samples - Bounded groups owned by the current summary.
 * @param row - Affected module in traversal order.
 * @param gap - Whether the module has a measured coverage gap.
 * @returns The group that may keep the module as an example.
 */
function sampleGroup(samples: Samples, row: ImpactModule, gap: boolean) {
  if (gap) return samples.concerns
  return row.testVia ? samples.others : samples.unlinked
}

/**
 * Count a module by distance, test evidence and measured gap.
 * @param counts - Totals owned by the current summary.
 * @param row - Affected module in traversal order.
 * @param gap - Whether the module has a measured coverage gap.
 */
function countModule(counts: ImpactCounts, row: ImpactModule, gap: boolean) {
  counts.changed += Number(row.distance === 0)
  counts.direct += Number(row.distance === 1)
  counts.withoutTest += Number(!row.testVia)
  counts.gaps += Number(gap)
}

/**
 * Add a module's added and missed lines, or count it as unmeasured.
 * @param counts - Totals owned by the current summary.
 * @param coverage - Execution evidence for a single module.
 */
function countLines(counts: ImpactCounts, coverage: LineEvidence) {
  if (coverage.status === CoverageStatus.Unknown) {
    counts.unknown++
    return
  }
  counts.added += coverage.added
  counts.missed += coverage.missedAdded.length
}

/**
 * Count the entire traversal once and keep only bounded examples per priority.
 * @param modules - Unique affected modules in traversal order.
 * @returns Exact totals and examples ordered by coverage gaps, missing tests and other changes.
 */
function summarize(modules: readonly ImpactModule[]) {
  const counts: ImpactCounts = {
    changed: 0,
    direct: 0,
    unknown: 0,
    withoutTest: 0,
    gaps: 0,
    added: 0,
    missed: 0,
  }
  const samples: Samples = { concerns: [], unlinked: [], others: [] }
  for (const row of modules) {
    const gap = hasCoverageGap(row.coverage)
    countModule(counts, row, gap)
    sampleModule(samples, row, gap)
    countLines(counts, row.coverage)
  }
  const { concerns, unlinked, others } = samples
  return { counts, examples: [...concerns, ...unlinked, ...others] }
}

/**
 * Describe graph completeness independently of coverage.
 * @param impact - Traversal and parsing diagnostics.
 * @returns A summary of parsed and unresolved inputs.
 */
function describeScope({ diagnostics: d, unassessed }: Impact) {
  return summaryRow(
    words(d.parsed, 'parsed'),
    words(d.skipped.length, 'skipped'),
    count(d.unresolved.length, 'unresolved local import'),
    words(d.computed, 'computed'),
    count(d.inferred.length, 'inferred entry'),
    words(count(unassessed.length, 'change'), 'outside graph'),
  )
}

/**
 * Name the evidence and dependency path without terminal control sequences.
 * @param row - One sampled module or test.
 * @returns A safe terminal line.
 */
function describePath(row: ImpactModule | LinkedTest) {
  const evidence = 'coverage' in row ? cue(row) : 'Candidate test'
  const path = row.via ? transition(row.via, row.path) : row.path
  return summaryRow(evidence, path)
}

/**
 * Distinguish unmeasured modules from measured misses on added lines.
 * @param counts - Aggregated counters.
 * @param total - Number of affected modules.
 * @returns A coverage line for the selected scope.
 */
function describeCoverage(counts: ImpactCounts, total: number) {
  if (counts.unknown === total) return 'No line coverage matched this scope.'
  const executed = counts.added - counts.missed
  return summaryRow(
    words(count(counts.gaps, 'file'), 'with zero hits or missed additions'),
    words(ratio(executed, counts.added), 'instrumented added lines executed'),
  )
}

/**
 * Keep repository-level structural evidence distinct from the affected sample.
 * @param graph - Production import measurements for the selected revision.
 * @returns Cycle count, folder crossings and the measured grouping proxy.
 */
function topology(graph: ModuleStructure) {
  const { edges, crossFolderEdges, folderLocality, cycles } = graph
  const locality =
    folderLocality === null
      ? 'No local edges'
      : `${(folderLocality * 100).toFixed(1)}% within folders`
  return summaryRow(
    'Repository imports',
    count(cycles.length, 'cyclic group'),
    words(ratio(crossFolderEdges, edges), 'cross-folder imports'),
    locality,
  )
}

/**
 * Prioritize measured gaps and display a bounded sample of dependency paths.
 * @param impact - Results for one revision.
 * @returns Multiline text with totals and a pointer to the complete graph.
 */
export function describeImpact(impact: Impact) {
  const { modules, tests, outsideTests } = impact
  const { counts, examples } = summarize(modules)
  const indirect = modules.length - counts.changed - counts.direct
  const edited = tests.reduce((sum, test) => sum + Number(test.changed), 0)
  const sample = [...examples, ...tests.slice(0, sampleLimit)].slice(
    0,
    sampleLimit,
  )
  return lines([
    summaryRow(
      count(counts.changed, 'changed source'),
      count(counts.direct, 'direct consumer'),
      words(indirect, 'indirect'),
    ),
    summaryRow(
      count(tests.length, 'candidate test'),
      words(edited, 'edited'),
      words(count(outsideTests.length, 'test edit'), 'outside these paths'),
    ),
    summaryRow(
      words(counts.withoutTest, 'without a test path'),
      words(counts.unknown, 'with unknown coverage'),
    ),
    describeCoverage(counts, modules.length),
    describeScope(impact),
    topology(impact.architecture),
    ...sample.map(describePath),
    'Static paths suggest tests to verify. Use --file to focus, --json for all results.',
  ])
}

/**
 * Sanitize a graph label and preserve both ends of long paths.
 * @param row - Module or test reached by traversal.
 * @returns A role and path suitable for a quoted Mermaid label.
 */
function nodeLabel(row: ImpactModule | LinkedTest) {
  const name = row.path.replace(/[^\p{L}\p{N} ._/@-]/gu, '_')
  const label =
    name.length > 64 ? `${name.slice(0, 20)}…${name.slice(-40)}` : name
  return summaryRow(nodeRole(row), label)
}

/**
 * Name a node's part in the change together with its review cue.
 * @param row - Module or test reached by traversal.
 * @returns Role text for the node label.
 */
function nodeRole(row: ImpactModule | LinkedTest) {
  if (!('coverage' in row)) return 'Candidate test'
  return summaryRow(row.distance ? 'Consumer' : 'Changed', cue(row))
}

/**
 * Emphasize a module with a measured coverage gap.
 * @param row - Module or test reached by traversal.
 * @param id - Node identifier in the diagram.
 * @returns A style line, or nothing for tests and covered modules.
 */
function highlight(row: ImpactModule | LinkedTest, id: string) {
  return 'coverage' in row && hasCoverageGap(row.coverage)
    ? [
        `  style ${id} fill:#fff1e6,stroke:#a33a12,stroke-width:3px,color:#491600`,
      ]
    : []
}

/**
 * Draw one node, its emphasis and the edge from the file that leads to it.
 * @param row - Module or test reached by traversal.
 * @param ids - Node identifiers by path.
 * @returns Mermaid lines for the node.
 */
function nodeLines(
  row: ImpactModule | LinkedTest,
  ids: ReadonlyMap<string, string>,
) {
  const id = String(ids.get(row.path))
  const edge = row.via ? [`  ${String(ids.get(row.via))} --> ${id}`] : []
  return [`  ${id}["${nodeLabel(row)}"]`, ...highlight(row, id), ...edge]
}

/**
 * Render a breadth-first excerpt with safe labels and visible truncation.
 * @param impact - Module and test lists, each already ordered by distance.
 * @returns Mermaid source with at most 30 file nodes and a count of omitted paths.
 */
export function diagram({ modules, tests }: Impact) {
  // Only the first page of each ordered list can contribute to the combined page.
  const rows = [
    ...modules.slice(0, diagramLimit),
    ...tests.slice(0, diagramLimit),
  ]
    .sort((a, b) => a.distance - b.distance)
    .slice(0, diagramLimit)
  const ids = new Map(rows.map((r, i) => [r.path, `n${i.toString()}`]))
  const graph = ['flowchart LR', ...rows.flatMap((row) => nodeLines(row, ids))]
  const omitted = modules.length + tests.length - rows.length
  if (omitted) graph.push(`  more["${count(omitted, 'more file')} in JSON"]`)
  if (!rows.length) graph.push('  empty["No changed source in graph"]')
  return lines(graph)
}
