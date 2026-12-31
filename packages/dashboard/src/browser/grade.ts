/** @file Present the repository-wide assessment and link to exact sets of revisions. */
import {
  gradeAreas,
  type Area,
  type GradePeriod,
  type RepositoryGrade,
} from '@commit-fit/reporting'
import { html, nothing, render } from 'lit-html'
import { styleMap } from 'lit-html/directives/style-map.js'
import { text, percent, date } from './locale.js'

type Open = (label: string, ids: string[]) => void

/**
 * Pair each dimension with its measured denominator.
 * @param period - Selected window.
 * @param key - Dimension identifier.
 * @returns Localized counts or a statement of missing evidence.
 */
function signal(period: GradePeriod, key: Area) {
  const value = period.areas[key]
  return text('signals', {
    flagged: value.flagged.length,
    measured: value.measured.length,
    signal: text(`${key}Signal`),
  })
}

/**
 * Explain why a window cannot be graded from its signals.
 * @param period - Current window.
 * @returns Limitation, or nothing for a complete window with changes.
 */
function limitation(period: GradePeriod) {
  if (period.incomplete) return text('limited')
  if (!period.changes) return text('emptyWindow')
  return undefined
}

/**
 * Surface critical results before routine evidence gaps.
 * @param period - Current window.
 * @returns Collapsed explanation.
 */
function drivers(period: GradePeriod) {
  if (period.critical.length)
    return text('critical', { count: period.critical.length })
  return (
    limitation(period) ??
    period.reasons
      .map((key) =>
        period.areas[key].grade === 'Unrated'
          ? text('insufficient', { area: text(key) })
          : signal(period, key),
      )
      .join('  ·  ')
  )
}

/**
 * Expose measured evidence without mounting individual records.
 * @param label - Localized evidence category.
 * @param ids - Selected revision identifiers.
 * @param open - Open the selected log subset.
 * @returns An action for a nonempty subset.
 */
function link(label: string, ids: string[], open: Open) {
  return ids.length
    ? html`<button
        @click=${() => {
          open(label, ids)
        }}
      >
        ${text('labeledCount', { label, count: ids.length })}
      </button>`
    : nothing
}

/**
 * Keep a measured zero distinct from an absent measurement.
 * @param period - Selected window.
 * @param key - Dimension identifier.
 * @returns Rate and proportion track when available.
 */
function track(period: GradePeriod, key: Area) {
  const { rate } = period.areas[key]
  if (rate === null) return nothing
  const label = text('signalRate', {
    signals: signal(period, key),
    rate: percent(rate / 100),
  })
  return html`<b>${label}</b>
    <div class="grade-track">
      <i style=${styleMap({ width: `${String(rate)}%` })}></i>
    </div>`
}

/**
 * Present a dimension and its drill-downs.
 * @param assessment - Both assessed windows.
 * @param key - Dimension identifier.
 * @param open - Evidence drill-down.
 * @returns A row with prior grade, current coverage and available actions.
 */
function dimension(assessment: RepositoryGrade, key: Area, open: Open) {
  const value = assessment.current.areas[key]
  const prior = assessment.previous.areas[key].grade
  const area = text(key)
  const evidence = value.possible
    ? text('areaEvidence', {
        prior,
        possible: value.possible,
        count: value.measured.length,
      })
    : text('emptyArea', { prior })
  return html`<div class="grade-area">
    <div>
      <b data-grade=${value.grade}
        >${text('areaGrade', { area, grade: value.grade })}</b
      ><small>${evidence}</small>
    </div>
    <div>
      ${track(assessment.current, key)}<small>${text(`${key}Help`)}</small>
    </div>
    <div class="grade-actions">
      ${link(text('concerns', { area }), value.flagged, open)}
      ${link(text('measured', { area }), value.measured, open)}
      ${link(text('unmeasured', { area }), value.unmeasured, open)}
    </div>
  </div>`
}

/**
 * Show every graded dimension at a glance so the weakest one is visible before expanding.
 * @param period - Current window.
 * @returns One labeled letter per dimension.
 */
function areaChips(period: GradePeriod) {
  return html`<span class="grade-areas"
    >${gradeAreas.map((key) => {
      const { grade } = period.areas[key]
      return html`<span data-grade=${grade}
        ><b>${grade === 'Unrated' ? '—' : grade}</b>${text(key)}</span
      >`
    })}</span
  >`
}

/**
 * Expose the grade and evidence confidence without expanding the panel.
 * @param assessment - Repository assessment.
 * @returns A keyboard-accessible summary.
 */
function heading(assessment: RepositoryGrade) {
  const { current, previous, movement, policy } = assessment
  const { grade, confidence } = current
  const window = text('gradeWindow', {
    days: text('day', { count: policy.windowDays }),
    confidence: text(confidence),
  })
  const trend =
    movement === 'No comparison'
      ? window
      : text('trend', {
          window,
          movement: text(movement),
          previous: previous.grade,
        })
  return html`<summary>
    <span class="grade-letter" role="img" aria-label=${text('grade', { grade })}
      >${grade === 'Unrated' ? '—' : grade}</span
    >
    <span class="grade-copy"
      ><b>${text('gradeTitle', { meaning: text(grade) })}</b
      ><small>${trend}</small></span
    >
    <span class="grade-drivers">${drivers(current)}</span>
    <span class="grade-toggle">${text('gradeDetails')}</span>
    ${areaChips(current)}
  </summary>`
}

/**
 * Explain the exact policy used by this report.
 * @param assessment - Current grade and comparison rules.
 * @returns Thresholds, evidence requirements and prior grade.
 */
function guide(assessment: RepositoryGrade) {
  const { policy, previous, current, movement } = assessment
  const [a, b, c] = policy.maximumRates
  const comparison =
    movement === 'No comparison'
      ? text('noComparison')
      : text('previous', {
          days: text('day', { count: policy.windowDays }),
          previous: previous.grade,
          grade: current.grade,
          movement: text(movement),
        })
  return html`<div class="grade-guide">
    <b>${text('grading', { version: policy.version })}</b>
    <p>
      ${text('criteria', { changes: policy.minimumChanges, share: percent(policy.minimumShare) })}
    </p>
    <p>
      ${text('thresholds', { a: percent(a / 100), b: percent(b / 100), c: percent(c / 100) })}
    </p>
    <p>${comparison}</p>
  </div>`
}

/**
 * Mount the repository assessment independently of shared history filters.
 * @param root - Region for the grade.
 * @param assessment - Complete evidence and policy.
 * @param open - Navigate to an exact revision set.
 */
export function showGrade(
  root: HTMLElement,
  assessment: RepositoryGrade,
  open: Open,
) {
  const { current } = assessment
  const through = current.through
    ? date(new Date(current.through))
    : text('unknownDate')
  const fragment = document.createDocumentFragment()
  render(
    html`<details class="grade-card" data-grade=${current.grade}>
      ${heading(assessment)}
      <div class="grade-body">
        <p>${text('scope', { through, count: current.changes })}</p>
        ${link(text('confirmed'), current.critical, open)}
        ${gradeAreas.map((key) => dimension(assessment, key, open))}
        ${guide(assessment)}
      </div>
    </details>`,
    fragment,
  )
  root.replaceChildren(fragment)
}
