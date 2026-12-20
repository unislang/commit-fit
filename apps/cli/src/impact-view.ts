/** @file Present bounded review cues and graph excerpts for terminal and Markdown readers. */
import { clean, type changeImpact } from '@commit-fit/analysis'

type Impact = ReturnType<typeof changeImpact>
type Row = Impact['modules'][number]

/**
 * Format measured misses before structural observations.
 * @param row - One source or downstream consumer.
 * @returns Review cue with measured lines or explicit uncertainty.
 */
function cue(row: Row) {
  const c = row.coverage
  if (c.missedAdded?.length)
    return 'Missed added lines ' + c.missedAdded.slice(0, 5).join(', ')
  if (c.status === 'zero') return 'Zero executed lines'
  const test = row.testVia ? 'Test path' : 'No test path found'
  return (
    test +
    ' · ' +
    (c.total
      ? String(c.covered) + '/' + String(c.total) + ' lines'
      : 'coverage unknown')
  )
}

/**
 * Prioritize measured gaps and display a bounded sample of dependency paths.
 * @param impact - Results for one revision.
 * @returns Multiline text with totals and a pointer to the complete graph.
 */
export function describeImpact(impact: Impact) {
  const { modules, tests, outsideTests, diagnostics: d, unassessed } = impact
  const misses = modules.filter(
    (m) => m.coverage.missedAdded?.length || m.coverage.status === 'zero',
  )
  const gaps = modules.filter((m) => !m.testVia)
  const measured = modules.flatMap(({ coverage }) =>
    coverage.total === undefined ? [] : [coverage],
  )
  const added = measured.reduce((sum, entry) => sum + entry.added, 0)
  const missed = measured.reduce(
    (sum, entry) => sum + entry.missedAdded.length,
    0,
  )
  const sample = [...new Set([...misses, ...gaps, ...modules, ...tests])].slice(
    0,
    10,
  )
  return [
    String(modules.filter((m) => !m.distance).length) +
      ' changed sources · ' +
      String(modules.filter((m) => m.distance === 1).length) +
      ' direct consumers · ' +
      String(modules.filter((m) => m.distance > 1).length) +
      ' indirect',
    String(tests.length) +
      ' candidate tests · ' +
      String(tests.filter((t) => t.changed).length) +
      ' edited · ' +
      String(outsideTests.length) +
      ' test edits outside these paths',
    String(gaps.length) +
      ' without a test path · ' +
      String(modules.length - measured.length) +
      ' with unknown coverage',
    measured.length
      ? String(misses.length) +
        ' files with zero hits or missed additions · ' +
        String(added - missed) +
        '/' +
        String(added) +
        ' instrumented added lines executed'
      : 'No line coverage matched this scope.',
    String(d.parsed) +
      ' parsed · ' +
      String(d.skipped.length) +
      ' skipped · ' +
      String(d.unresolved.length) +
      ' unresolved local imports · ' +
      String(d.computed) +
      ' computed · ' +
      String(d.inferred.length) +
      ' inferred entries · ' +
      String(unassessed.length) +
      ' changes outside graph',
    ...sample.map((s) =>
      clean(
        ('coverage' in s ? cue(s) : 'Candidate test') +
          ' · ' +
          (s.via ? s.via + ' → ' : '') +
          s.path,
      ),
    ),
    'Static paths suggest tests to verify. Use --file to focus, --json for all results.',
  ].join('\n')
}

/**
 * Render a breadth-first excerpt with safe labels and visible truncation.
 * @param impact - Traversal in which each predecessor precedes its consumers.
 * @returns Mermaid source with at most 30 file nodes and a count of omitted paths.
 */
export function diagram(impact: Impact) {
  const all = [...impact.modules, ...impact.tests].sort(
    (a, b) => a.distance - b.distance,
  )
  const rows = all.slice(0, 30)
  const ids = new Map(rows.map((r, i) => [r.path, 'n' + String(i)]))
  const lines = ['flowchart LR']
  for (const r of rows) {
    const id = String(ids.get(r.path))
    const role =
      'coverage' in r
        ? (r.distance ? 'Consumer' : 'Changed') + ' · ' + cue(r)
        : 'Candidate test'
    const name = r.path.replace(/[^\p{L}\p{N} ._/@-]/gu, '_')
    const label =
      name.length > 64 ? name.slice(0, 20) + '…' + name.slice(-40) : name
    lines.push('  ' + id + '["' + role + ' · ' + label + '"]')
    if (
      'coverage' in r &&
      (r.coverage.status === 'zero' || r.coverage.missedAdded?.length)
    )
      lines.push(
        '  style ' +
          id +
          ' fill:#fff1e6,stroke:#a33a12,stroke-width:3px,color:#491600',
      )
    if (r.via) lines.push('  ' + String(ids.get(r.via)) + ' --> ' + id)
  }
  if (all.length > rows.length)
    lines.push(
      '  more["' + String(all.length - rows.length) + ' more files in JSON"]',
    )
  if (!rows.length) lines.push('  empty["No changed source in graph"]')
  return lines.join('\n')
}
