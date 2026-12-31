/** @file Present scoped contributor rates with named measures, missing-data states and revision links. */
import { render as mount, html, nothing } from 'lit-html'
import { styleMap } from 'lit-html/directives/style-map.js'
import { precise, number, text as message } from './locale.js'
import {
  contributorQuery,
  comparisonNote,
  measures,
  type ContributorRow,
  type Measure,
  type Example,
} from '@commit-fit/reporting'
import type { Report, Commit } from '@commit-fit/domain'
import { el } from './element.js'
import { evidenceBrowser } from './evidence-browser.js'
import { pages } from './pagination.js'

type Comparison = ReturnType<ReturnType<typeof contributorQuery>>
type Open = (id: string) => void
const concerns = new Set<Measure>(['growth', 'losses', 'followups'])

/**
 * Pair a proportional bar with exact counts and a readable missing-data label.
 * @param row - One contributor in this selection.
 * @param key - Signal represented by this column.
 * @param active - Current sort and drill-down dimension.
 * @returns A measured rate or an explicit missing-data state.
 */
function rate(row: ContributorRow, key: Measure, active: Measure) {
  return html`<span
    class=${key === active ? 'contribution-rate chosen' : 'contribution-rate'}
  >
    <span>${message(key)}</span>
    ${proportion(row, key)}
  </span>`
}
/**
 * Show exact counts above a proportional bar, or say that nothing was eligible.
 * @param row - One contributor in this selection.
 * @param key - Signal represented by this column.
 * @returns A fraction with its bar, or a missing-data label.
 */
function proportion(row: ContributorRow, key: Measure) {
  const { hits, eligible } = row.rates[key]
  if (!eligible) return html`<span>${message('noData')}</span>`
  const width = `${String((100 * hits) / eligible)}%`
  return html`<b>${message('fraction', { hits, eligible })}</b>
    <span class="rate-track" aria-hidden="true"
      ><i
        class=${concerns.has(key) ? 'review' : 'observed'}
        style=${styleMap({ width })}
      ></i
    ></span>`
}
/**
 * Summarize the denominator of a contributor's test and documentation rates.
 * @param body - Expanded contributor row.
 * @param row - Evidence for this contributor in the current selection.
 */
function contributionTotals(body: HTMLElement, row: ContributorRow) {
  const totals = [
    ['selected', row.changes],
    ['withTests', row.testChanges],
    ['withDocs', row.docChanges],
  ] as const
  const fragment = document.createDocumentFragment()
  mount(
    html`<p class="contribution-author">${row.author}</p>
      <dl class="contribution-totals">
        ${totals.map(
          ([key, count]) =>
            html`<div>
              <dt>${message(key)}</dt>
              <dd>${number(count)}</dd>
            </div>`,
        )}
      </dl>`,
    fragment,
  )
  body.append(fragment)
}
/**
 * Render one supporting revision and its optional correction link.
 * @param evidence - One eligible revision.
 * @param open - Open the original or corrective revision.
 * @returns An escaped evidence row with independent actions.
 */
function revision(evidence: Example, open: Open) {
  const { id, match, date, source, detail } = evidence
  return html`<div class="contribution-example">
    <button
      class="link mono"
      @click=${() => {
        open(id)
      }}
    >
      ${id.slice(0, 9)}
    </button>
    <b>${message(match ? 'observed' : 'absent')}</b>
    <span>${date.slice(0, 10)} · ${detail}</span>
    ${
      source
        ? html`<button
            class="link"
            @click=${() => {
              open(source)
            }}
          >
            ${message('correction')}
          </button>`
        : nothing
    }
  </div>`
}
/**
 * Show additional measures inside the disclosure without repeating the active rate.
 * @param body - Contributor details host.
 * @param row - Measured contributions.
 * @param metric - Selected measure.
 * @param visible - Measures with available evidence.
 */
function otherRates(
  body: HTMLElement,
  row: ContributorRow,
  metric: Measure,
  visible: readonly Measure[],
) {
  const more = el(body, 'div', undefined, 'contribution-more')
  mount(
    visible
      .filter((key) => key !== metric)
      .map((key) => rate(row, key, metric)),
    more,
  )
}
/**
 * Render a bounded set of supporting revisions only when the author row is opened.
 * @param item - Author disclosure.
 * @param row - Evidence for the selected signal.
 * @param metric - Signal to explain.
 * @param visible - Metrics represented in the active comparison.
 * @param open - Navigate to a revision in the full log.
 */
function examples(
  item: HTMLElement,
  row: ContributorRow,
  metric: Measure,
  visible: readonly Measure[],
  open: Open,
) {
  const body = el(item, 'div', undefined, 'contribution-details')
  otherRates(body, row, metric, visible)
  contributionTotals(body, row)
  if (!row.examples.length) {
    el(body, 'p', message('noEvidence', { label: message(metric) }))
    return
  }
  evidenceBrowser(
    body,
    row.examples,
    {
      unit: 'eligible changes',
      positive: message('signal'),
      negative: message('noSignal'),
      /**
       * Identify observations in the first outcome group.
       * @param item - Individual evidence record.
       * @returns Whether the first outcome applies.
       */
      match: (item) => item.match,
    },
    (parent, records) => {
      const fragment = document.createDocumentFragment()
      mount(
        records.map((value) => revision(value, open)),
        fragment,
      )
      parent.append(fragment)
    },
  )
}

/**
 * Show one contributor's score alongside its sample size warning and missing evidence.
 * @param row - Contributor selected by the pager.
 * @param comparison - Active measure and ranking policy.
 * @returns Identity and uncertainty labels for a collapsed row.
 */
function identityCell(row: ContributorRow, comparison: Comparison) {
  const { metric, minimumChanges } = comparison
  const { hits, eligible } = row.rates[metric]
  const pct = eligible ? precise(hits / eligible) : message('noData')
  const label = eligible < minimumChanges ? message('small') : message(metric)
  return html`<span class="contribution-id">
    <b>${rankedName(row)}</b>
    <span>${pct} · ${label}</span>
    ${missingNote(metric, hits, eligible)} ${reviewNote(metric, hits)}
  </span>`
}
const coverage = new Set<Measure>(['tests', 'docs'])
/**
 * Name a contributor, prefixed by rank when the sample supports ranking.
 * @param row - Contributor selected by the pager.
 * @returns Display name with an optional rank.
 */
function rankedName(row: ContributorRow) {
  const name = row.name || row.author
  return row.rank === null
    ? name
    : message('rankedName', { rank: row.rank, name })
}
/**
 * Count eligible changes that lack tests or documentation.
 * @param metric - Active measure.
 * @param hits - Changes showing the signal.
 * @param eligible - Changes where the signal could appear.
 * @returns A gap label for coverage measures with eligible changes, otherwise nothing.
 */
function missingNote(metric: Measure, hits: number, eligible: number) {
  if (!eligible || !coverage.has(metric)) return nothing
  return html`<span class="contribution-gap"
    >${message('missing', { count: eligible - hits })}</span
  >`
}
/**
 * Ask for review of the evidence behind an observed concern.
 * @param metric - Active measure.
 * @param hits - Changes showing the signal.
 * @returns A review label for concerns with observations, otherwise nothing.
 */
function reviewNote(metric: Measure, hits: number) {
  if (!hits || !concerns.has(metric)) return nothing
  return html`<span class="contribution-gap"
    >${message('reviewEvidence')}</span
  >`
}
/**
 * Show available observations even when ranking would be misleading.
 * @param parent - Paged result list.
 * @param comparison - One selection with a minimum evidence threshold.
 * @param open - Navigate to the original revision or a corrective change.
 */
function render(parent: HTMLElement, comparison: Comparison, open: Open) {
  parent.replaceChildren()
  const { metric, rows } = comparison
  el(
    parent,
    'p',
    comparisonNote(comparison, message),
    'contribution-note',
  ).setAttribute('role', 'status')
  if (!rows.length) el(parent, 'p', message('emptyComparison'))
  const visible = measures.filter(
    (key) => key === metric || rows.some((row) => row.rates[key].eligible),
  )
  parent.style.setProperty('--signal-columns', String(visible.length))
  pages(parent, rows, message('comparisons'), (root, row) => {
    const item = el(root, 'details')
    const summary = el(item, 'summary')
    mount(
      [
        identityCell(row, comparison),
        ...visible.map((key) => rate(row, key, metric)),
      ],
      summary,
    )
    item.ontoggle = () => {
      if (item.open && item.children.length === 1)
        examples(item, row, metric, visible, open)
    }
  })
}

/**
 * Keep the selected comparison dimension while applying new history filters.
 * @param root - Dashboard contributor section.
 * @param report - Full repository context including unfiltered corrections.
 * @param open - Full-history commit navigator.
 * @returns A renderer over the current commit selection.
 */
export function contributionPanel(
  root: HTMLElement,
  report: Report,
  open: Open,
) {
  const compare = contributorQuery(report)
  const tools = el(root, 'div', undefined, 'row')
  const label = el(tools, 'label', `${message('compareBy')} `)
  const select = el(label, 'select')
  for (const key of measures) el(select, 'option', message(key)).value = key
  el(tools, 'small', message('openRow'))
  const result = el(root, 'div')
  return (rows: Commit[]) => {
    /** Refresh the selected signal without discarding the current filters. */
    function draw() {
      render(
        result,
        compare(rows, measures[select.selectedIndex] ?? 'tests'),
        open,
      )
    }
    select.onchange = draw
    draw()
  }
}
