/** @file Present bounded review cues and graph excerpts for terminal and Markdown readers. */
import {
  clean,
  CoverageStatus,
  type changeImpact,
  type LineEvidence,
} from '@commit-fit/analysis'

type Impact = ReturnType<typeof changeImpact>
type Row = Impact['modules'][number]
type Test = Impact['tests'][number]
type Samples = { concerns: Row[]; unlinked: Row[]; others: Row[] }
const sampleLimit = 10
const diagramLimit = 30
const separator = ' · '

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
function cue({ coverage, testVia }: Row) {
  const test = testVia ? 'Test path' : 'No test path found'
  if (coverage.status === CoverageStatus.Unknown)
    return `${test} · coverage unknown`
  if (coverage.missedAdded.length)
    return `Missed added lines ${coverage.missedAdded.slice(0, 5).join(', ')}`
  if (coverage.status === CoverageStatus.Zero) return 'Zero executed lines'
  return `${test} · ${coverage.covered.toString()}/${coverage.total.toString()} lines`
}

/**
 * Retain the earliest examples in each priority group without storing every row.
 * @param samples - Bounded groups owned by the current summary.
 * @param row - Affected module in traversal order.
 * @param gap - Whether the module has a measured coverage gap.
 */
function sampleModule(samples: Samples, row: Row, gap: boolean) {
  const group = gap
    ? samples.concerns
    : row.testVia
      ? samples.others
      : samples.unlinked
  if (group.length < sampleLimit) group.push(row)
}

/**
 * Count the entire traversal once and keep only bounded examples per priority.
 * @param modules - Unique affected modules in traversal order.
 * @returns Exact totals and examples ordered by coverage gaps, missing tests and other changes.
 */
function summarize(modules: readonly Row[]) {
  const counts = {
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
    if (row.distance === 0) counts.changed++
    if (row.distance === 1) counts.direct++
    if (!row.testVia) counts.withoutTest++
    const gap = hasCoverageGap(row.coverage)
    if (gap) counts.gaps++
    sampleModule(samples, row, gap)
    if (row.coverage.status === CoverageStatus.Unknown) {
      counts.unknown++
      continue
    }
    counts.added += row.coverage.added
    counts.missed += row.coverage.missedAdded.length
  }
  const { concerns, unlinked, others } = samples
  return { counts, examples: [...concerns, ...unlinked, ...others] }
}

/**
 * Pair a numeric total with its terminal label.
 * @param value - Computed count.
 * @param label - Meaning of the count.
 * @returns One field of a summary line.
 */
function count(value: number, label: string) {
  return `${value.toString()} ${label}`
}

/**
 * Describe graph completeness independently of coverage.
 * @param impact - Traversal and parsing diagnostics.
 * @returns A summary of parsed and unresolved inputs.
 */
function describeScope({ diagnostics: d, unassessed }: Impact) {
  return [
    count(d.parsed, 'parsed'),
    count(d.skipped.length, 'skipped'),
    count(d.unresolved.length, 'unresolved local imports'),
    count(d.computed, 'computed'),
    count(d.inferred.length, 'inferred entries'),
    count(unassessed.length, 'changes outside graph'),
  ].join(separator)
}

/**
 * Name the evidence and dependency path without terminal control sequences.
 * @param row - One sampled module or test.
 * @returns A safe terminal line.
 */
function describePath(row: Row | Test) {
  const evidence = 'coverage' in row ? cue(row) : 'Candidate test'
  const path = row.via ? `${row.via} → ${row.path}` : row.path
  return clean(`${evidence} · ${path}`)
}

/**
 * Distinguish unmeasured modules from measured misses on added lines.
 * @param counts - Aggregated counters.
 * @param total - Number of affected modules.
 * @returns A coverage line for the selected scope.
 */
function describeCoverage(
  counts: ReturnType<typeof summarize>['counts'],
  total: number,
) {
  if (counts.unknown === total) return 'No line coverage matched this scope.'
  const executed = counts.added - counts.missed
  return [
    count(counts.gaps, 'files with zero hits or missed additions'),
    `${executed.toString()}/${counts.added.toString()} instrumented added lines executed`,
  ].join(separator)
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
  return [
    [
      count(counts.changed, 'changed sources'),
      count(counts.direct, 'direct consumers'),
      count(indirect, 'indirect'),
    ].join(separator),
    [
      count(tests.length, 'candidate tests'),
      count(edited, 'edited'),
      count(outsideTests.length, 'test edits outside these paths'),
    ].join(separator),
    [
      count(counts.withoutTest, 'without a test path'),
      count(counts.unknown, 'with unknown coverage'),
    ].join(separator),
    describeCoverage(counts, modules.length),
    describeScope(impact),
    ...sample.map(describePath),
    'Static paths suggest tests to verify. Use --file to focus, --json for all results.',
  ].join('\n')
}

/**
 * Sanitize a graph label and preserve both ends of long paths.
 * @param row - Module or test reached by traversal.
 * @returns A role and path suitable for a quoted Mermaid label.
 */
function nodeLabel(row: Row | Test) {
  const role =
    'coverage' in row
      ? [row.distance ? 'Consumer' : 'Changed', cue(row)].join(separator)
      : 'Candidate test'
  const name = row.path.replace(/[^\p{L}\p{N} ._/@-]/gu, '_')
  const label =
    name.length > 64 ? `${name.slice(0, 20)}…${name.slice(-40)}` : name
  return `${role} · ${label}`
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
  const lines = ['flowchart LR']
  for (const row of rows) {
    const id = String(ids.get(row.path))
    lines.push(`  ${id}["${nodeLabel(row)}"]`)
    if ('coverage' in row && hasCoverageGap(row.coverage))
      lines.push(
        `  style ${id} fill:#fff1e6,stroke:#a33a12,stroke-width:3px,color:#491600`,
      )
    if (row.via) lines.push(`  ${String(ids.get(row.via))} --> ${id}`)
  }
  const omitted = modules.length + tests.length - rows.length
  if (omitted) lines.push(`  more["${omitted.toString()} more files in JSON"]`)
  if (!rows.length) lines.push('  empty["No changed source in graph"]')
  return lines.join('\n')
}
