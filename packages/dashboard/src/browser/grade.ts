/** @file Present the repository-wide assessment with progressive disclosure and exact commit links. */
import {
  gradeAreas,
  gradeLabels,
  type Area,
  type RepositoryGrade,
} from '@commit-fit/reporting'
import { el } from './element.js'

type Period = RepositoryGrade['current']
type Open = (label: string, ids: string[]) => void
const meaning = {
  A: 'Strong',
  B: 'Good',
  C: 'Review recommended',
  D: 'Priority review',
  F: 'Critical failure',
  Unrated: 'Unrated',
}
const signals = {
  safety: 'defect signals',
  verification: 'CI declines',
  maintainability: 'complexity increases',
  security: 'confirmed issues',
  documentation: 'missing doc additions',
}
const descriptions = {
  safety:
    'Use full DIFF reviews or import review and incident outcomes. Check defect signals against the original change.',
  verification:
    'Import before and after coverage, mutation scores or verified behaviors with --evidence. Inspect declines alongside test changes.',
  maintainability:
    'Measured production functions. Review increases reaching the configured complexity threshold.',
  security:
    'Recorded security outcomes for tagged or checked changes. Investigate confirmed failures.',
  documentation:
    'Changes with configured documentation tags. Check for missing documentation additions.',
}

/**
 * Describe the strongest drivers or evidence gaps without implying unknown means clear.
 * @param period - Current window.
 * @returns Compact summary for the collapsed panel.
 */
function drivers(period: Period) {
  if (period.critical.length)
    return (
      String(period.critical.length) +
      (period.critical.length === 1
        ? ' critical revision · Inspect now'
        : ' critical revisions · Inspect now')
    )
  if (period.incomplete) return 'Limited history · Run a full scan'
  if (!period.changes) return 'No eligible changes in this window'
  return period.reasons
    .map((key) => {
      const value = period.areas[key]
      if (value.grade === 'Unrated')
        return gradeLabels[key] + ' · insufficient data'
      return (
        String(value.flagged.length) +
        ' / ' +
        String(value.measured.length) +
        ' ' +
        signals[key]
      )
    })
    .join('  ·  ')
}

/**
 * Expose a precise, labeled subset without mounting any revision details.
 * @param host - Evidence button group.
 * @param label - Human-readable subset.
 * @param ids - Revision IDs in report order.
 * @param open - Reset shared filters and open this subset.
 */
function link(host: HTMLElement, label: string, ids: string[], open: Open) {
  if (!ids.length) return
  const button = el(host, 'button', label + ' (' + String(ids.length) + ')')
  button.onclick = () => {
    open(label, ids)
  }
}

/**
 * Render the numerator, measured population and prior result for a single dimension.
 * @param root - Grade breakdown.
 * @param assessment - Both windows from the same report.
 * @param key - Dimension identifier.
 * @param open - Evidence drill-down.
 */
function dimension(
  root: HTMLElement,
  assessment: RepositoryGrade,
  key: Area,
  open: Open,
) {
  const value = assessment.current.areas[key]
  const previous = assessment.previous.areas[key]
  const row = el(root, 'div', undefined, 'grade-area')
  const head = el(row, 'div')
  const title = el(head, 'b', gradeLabels[key] + ' · ' + value.grade)
  title.dataset.grade = value.grade
  const evidence = !value.possible
    ? 'No eligible changes'
    : String(value.measured.length) +
      ' of ' +
      String(value.possible) +
      ' measured'
  el(head, 'small', evidence + ' · Prior ' + previous.grade)
  const body = el(row, 'div')
  if (value.rate !== null) {
    const label =
      String(value.flagged.length) +
      ' / ' +
      String(value.measured.length) +
      ' ' +
      signals[key] +
      ' · ' +
      value.rate.toLocaleString(undefined, { maximumFractionDigits: 2 }) +
      '%'
    el(body, 'b', label)
    const track = el(body, 'div', undefined, 'grade-track')
    el(track, 'i').style.width = String(value.rate) + '%'
  }
  el(body, 'small', descriptions[key])
  const actions = el(row, 'div', undefined, 'grade-actions')
  link(actions, gradeLabels[key] + ' concerns', value.flagged, open)
  link(actions, gradeLabels[key] + ' measured', value.measured, open)
  link(actions, gradeLabels[key] + ' unmeasured', value.unmeasured, open)
}

/**
 * Render a compact native disclosure with severity text, evidence breadth and change over time.
 * @param root - Shared overview and health region.
 * @param assessment - Full repository results independent of user filters.
 * @param open - Navigate to an exact set of revisions.
 */
export function showGrade(
  root: HTMLElement,
  assessment: RepositoryGrade,
  open: Open,
) {
  const { current, previous, policy, movement } = assessment
  const grade = current.grade
  const details = el(root, 'details', undefined, 'grade-card')
  details.dataset.grade = grade
  const summary = el(details, 'summary')
  const badge = el(
    summary,
    'span',
    grade === 'Unrated' ? '—' : grade,
    'grade-letter',
  )
  badge.setAttribute('role', 'img')
  badge.setAttribute('aria-label', 'Grade ' + grade)
  const text = el(summary, 'span', undefined, 'grade-copy')
  el(text, 'b', 'Repository grade · ' + meaning[grade])
  const trend =
    movement === 'No comparison'
      ? ''
      : ' · ' + movement + ' from ' + previous.grade
  el(
    text,
    'small',
    String(policy.windowDays) +
      ' days · ' +
      current.confidence +
      ' confidence' +
      trend,
  )
  el(summary, 'span', drivers(current), 'grade-drivers')
  el(summary, 'span', 'Grade details', 'grade-toggle')
  const body = el(details, 'div', undefined, 'grade-body')
  el(
    body,
    'p',
    'Repository-wide through ' +
      (current.through?.slice(0, 10) ?? 'unknown date') +
      ' UTC · ' +
      String(current.changes) +
      ' changes. Opening evidence clears history filters.',
  )
  link(body, 'Confirmed critical changes', current.critical, open)
  for (const key of gradeAreas) dimension(body, assessment, key, open)
  const guide = el(body, 'div', undefined, 'grade-guide')
  el(guide, 'b', 'How grading works · v' + String(policy.version))
  el(
    guide,
    'p',
    'The weakest rated area sets the grade. Change safety, verification and maintainability each need at least ' +
      String(policy.minimumChanges) +
      ' measured changes and ' +
      String(policy.minimumShare * 100) +
      '% of eligible changes. Missing measurements stay unknown.',
  )
  const [a, b, c] = policy.maximumRates
  el(
    guide,
    'p',
    'Share with concerns · A ≤ ' +
      String(a) +
      '% · B ≤ ' +
      String(b) +
      '% · C ≤ ' +
      String(c) +
      '% · D above ' +
      String(c) +
      '%. Only a confirmed critical event triggers F. Confidence describes how complete the evidence is.',
  )
  el(
    guide,
    'p',
    movement === 'No comparison'
      ? 'No comparable prior window. Both periods need sufficient evidence for the same areas.'
      : 'Previous ' +
          String(policy.windowDays) +
          ' days · ' +
          previous.grade +
          ' → ' +
          grade +
          ' · ' +
          movement,
  )
}
