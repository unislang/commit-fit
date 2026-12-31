/** @file Explain the selected calendar period with linked change details. */

import { type Commit } from '@commit-fit/domain'
import type { Period, QualityMeasure } from '@commit-fit/reporting'
import { el } from './element.js'
import { compact } from './hotspots.js'
export type OpenCommits = (label: string, ids: string[]) => void

/** Lines changed in one file and the commits that changed it. */
interface Churn {
  lines: number
  ids: string[]
}

const UNMEASURED =
  'No measurement available. Check language support or model review coverage.'
const UNMATCHED =
  'No matching signals in the measured changes. Check coverage before drawing conclusions.'
const GENERAL_ADVICE =
  'Review the evidence in each patch and verify the suspected behavior with a focused test.'
/** Review guidance for measures that need specific advice. */
const ADVICE = new Map<QualityMeasure, string>([
  [
    'Cyclomatic complexity',
    'Inspect the largest branch changes. Look for decisions that can be isolated and test both outcomes.',
  ],
  [
    'Corrective changes',
    'Check the original change and verify the follow-up includes a regression test.',
  ],
])

/**
 * Read the measured complexity change of one commit.
 * @param c - Single commit.
 * @returns Signed change or zero without measurements.
 */
function delta(c: Commit) {
  return c.complexity?.delta ?? 0
}
/**
 * Calculate the absolute complexity change for ranking.
 * @param c - Single commit.
 * @returns Change magnitude or zero without measurements.
 */
function magnitude(c: Commit) {
  return Math.abs(delta(c))
}
/**
 * Format metric values while identifying missing data.
 * @param value - Possibly unavailable metric.
 * @returns Localized value or missing-data label.
 */
export function number(value: number | null) {
  return value === null
    ? '—'
    : value.toLocaleString('en-US', { maximumFractionDigits: 2 })
}
/**
 * Count commits with the matching singular or plural noun.
 * @param count - Number of commits.
 * @returns Formatted count and noun.
 */
function commitCount(count: number) {
  return number(count) + (count === 1 ? ' commit' : ' commits')
}
/**
 * Add the files of one commit to the per-file churn.
 * @param churn - Running totals by path.
 * @param c - Commit whose files are added.
 */
function tally(churn: Map<string, Churn>, c: Commit) {
  for (const file of c.files) {
    const entry = churn.get(file.path) ?? { lines: 0, ids: [] }
    entry.lines += file.added + file.deleted
    entry.ids.push(c.id)
    churn.set(file.path, entry)
  }
}
/**
 * Total changed lines and contributing commits for each file.
 * @param rows - Commits in the period.
 * @returns Churn by path in first-seen order.
 */
function churnByFile(rows: readonly Commit[]) {
  const churn = new Map<string, Churn>()
  for (const c of rows) tally(churn, c)
  return churn
}
/**
 * Group the commits of a period by author address.
 * @param rows - Commits in the period.
 * @returns Commits by author in first-seen order.
 */
function byAuthor(rows: readonly Commit[]) {
  const authors = new Map<string, Commit[]>()
  for (const c of rows)
    authors.set(c.author, [...(authors.get(c.author) ?? []), c])
  return authors
}
/**
 * Title the period and offer all of its commits.
 * @param root - Inspector region.
 * @param point - Selected period.
 * @param open - Callback opening a selection of commits.
 */
function heading(root: HTMLElement, point: Period, open: OpenCommits) {
  const head = el(root, 'div', undefined, 'row')
  el(head, 'h2', 'Changes · ' + point.date)
  const all = el(
    head,
    'button',
    'Open ' + commitCount(point.rows.length),
    'action-button',
  )
  all.onclick = () => {
    open(
      point.date,
      point.rows.map((c) => c.id),
    )
  }
}
/**
 * Show the period totals as labeled figures.
 * @param root - Inspector region.
 * @param point - Selected period.
 * @param files - Number of changed files.
 * @param contributors - Number of distinct authors.
 */
function totals(
  root: HTMLElement,
  point: Period,
  files: number,
  contributors: number,
) {
  const bins = el(root, 'div', undefined, 'period-metrics')
  for (const [label, value] of [
    ['Files', files],
    ['Added', point.rows.reduce((n, c) => n + c.added, 0)],
    ['Deleted', point.rows.reduce((n, c) => n + c.deleted, 0)],
    ['Contributors', contributors],
  ] as const) {
    const item = el(bins, 'div')
    el(item, 'small', label)
    el(item, 'strong', number(value))
  }
}
/**
 * List the five files with the most changed lines.
 * @param grid - Plot container.
 * @param churn - Churn by path.
 * @param open - Callback opening a selection of commits.
 */
function changedFiles(
  grid: HTMLElement,
  churn: Map<string, Churn>,
  open: OpenCommits,
) {
  const files = el(grid, 'section')
  el(files, 'h3', 'Most changed files')
  const sorted = [...churn].sort((a, b) => b[1].lines - a[1].lines)
  const max = Math.max(1, ...sorted.map((item) => item[1].lines))
  for (const [path, entry] of sorted.slice(0, 5)) {
    const button = el(files, 'button', undefined, 'lens-row')
    button.title = path
    button.setAttribute(
      'aria-label',
      path + ' · ' + number(entry.lines) + ' lines changed',
    )
    el(button, 'span', compact(path))
    el(button, 'b', number(entry.lines) + ' lines')
    el(button, 'i').style.width = String((100 * entry.lines) / max) + '%'
    button.onclick = () => {
      open(path, entry.ids)
    }
  }
}
/**
 * Name an author from their commits, falling back to the address.
 * @param list - Commits by the author.
 * @param id - Author address.
 * @returns Display name.
 */
function authorName(list: readonly Commit[], id: string) {
  return list[0]?.name || id
}
/**
 * List the five authors with the most commits.
 * @param grid - Plot container.
 * @param authors - Commits by author.
 * @param total - Number of commits in the period.
 * @param open - Callback opening a selection of commits.
 */
function contributions(
  grid: HTMLElement,
  authors: Map<string, Commit[]>,
  total: number,
  open: OpenCommits,
) {
  const people = el(grid, 'section')
  el(people, 'h3', 'Contributions')
  const ranked = [...authors].sort((a, b) => b[1].length - a[1].length)
  for (const [id, list] of ranked.slice(0, 5)) {
    const button = el(people, 'button', undefined, 'lens-row')
    el(button, 'span', authorName(list, id))
    el(button, 'b', commitCount(list.length))
    el(button, 'i').style.width = String((100 * list.length) / total) + '%'
    button.onclick = () => {
      open(
        id,
        list.map((c) => c.id),
      )
    }
  }
}
/**
 * Explain why a period offers no evidence to review.
 * @param point - Selected period.
 * @returns Guidance for missing evidence, or undefined when evidence exists.
 */
function missingEvidence(point: Period) {
  if (!point.eligible) return UNMEASURED
  if (!point.selected.length) return UNMATCHED
  return undefined
}
/**
 * Choose the review guidance for the period and measure.
 * @param point - Selected period.
 * @param measure - Current quality measure.
 * @returns Guidance sentence.
 */
function guidance(point: Period, measure: QualityMeasure) {
  return missingEvidence(point) ?? ADVICE.get(measure) ?? GENERAL_ADVICE
}
/**
 * Order the selected changes, largest complexity change first where relevant.
 * @param point - Selected period.
 * @param complexity - Whether the measure is cyclomatic complexity.
 * @returns Changes in display order.
 */
function ranked(point: Period, complexity: boolean) {
  const changes = [...point.selected]
  if (complexity) changes.sort((a, b) => magnitude(b) - magnitude(a))
  return changes
}
/**
 * Pick the finding that best explains one change.
 * @param c - Listed change.
 * @returns Defect signal, else the first finding, else undefined.
 */
function leadingFinding(c: Commit) {
  return (
    c.findings.find((f) => f.rule === 'DIFF defect signal') ?? c.findings[0]
  )
}
/**
 * Word the evidence shown beneath one change.
 * @param c - Listed change.
 * @param complexity - Whether the measure is cyclomatic complexity.
 * @returns Complexity change, leading finding detail, or undefined without either.
 */
function evidenceNote(c: Commit, complexity: boolean) {
  if (complexity) return 'Complexity change ' + number(delta(c))
  return leadingFinding(c)?.detail
}
/**
 * List review guidance and the changes that most deserve attention.
 * @param root - Inspector region.
 * @param point - Selected period.
 * @param measure - Current quality measure.
 * @param open - Callback opening a selection of commits.
 */
function reviewGuidance(
  root: HTMLElement,
  point: Period,
  measure: QualityMeasure,
  open: OpenCommits,
) {
  const evidence = el(root, 'section', undefined, 'period-evidence')
  el(evidence, 'h3', 'Review guidance')
  const complexity = measure === 'Cyclomatic complexity'
  el(evidence, 'p', guidance(point, measure))
  for (const c of ranked(point, complexity).slice(0, 4)) {
    const button = el(evidence, 'button', undefined, 'lens-row')
    el(button, 'span', c.title)
    el(button, 'b', c.id.slice(0, 9), 'mono')
    const note = evidenceNote(c, complexity)
    if (note !== undefined) el(button, 'small', note)
    button.onclick = () => {
      open(c.title, [c.id])
    }
  }
}
/**
 * Describe the active time interval and its most relevant changes.
 * @param root - Inspector region.
 * @param point - Selected period.
 * @param measure - Current quality measure.
 * @param open - Callback opening a selection of commits.
 */
export function inspectPeriod(
  root: HTMLElement,
  point: Period,
  measure: QualityMeasure,
  open: OpenCommits,
) {
  root.replaceChildren()
  const churn = churnByFile(point.rows)
  const authors = byAuthor(point.rows)
  heading(root, point, open)
  totals(root, point, churn.size, authors.size)
  const grid = el(root, 'div', undefined, 'plots')
  changedFiles(grid, churn, open)
  contributions(grid, authors, point.rows.length, open)
  reviewGuidance(root, point, measure, open)
}
