/** @file Present scoped contributor rates with named measures, missing-data states and revision links. */
import {
  compareContributors,
  comparisonNote,
  measures,
  measureLabels,
  type ContributorRow,
  type Measure,
} from '@commit-fit/reporting'
import type { Report, Commit } from '@commit-fit/domain'
import { el } from './element.js'
import { evidenceBrowser } from './evidence-browser.js'
import { pages } from './pagination.js'

type Comparison = ReturnType<typeof compareContributors>
type Open = (id: string) => void
const concerns = new Set<Measure>(['growth', 'losses', 'followups'])

/**
 * Pair a proportional bar with exact counts and a readable missing-data label.
 * @param parent - Author summary.
 * @param row - Selected author's observations.
 * @param key - Signal represented by this column.
 * @param active - Current sort and drill-down dimension.
 */
function rate(
  parent: HTMLElement,
  row: ContributorRow,
  key: Measure,
  active: Measure,
) {
  const { hits, eligible } = row.rates[key]
  const cell = el(parent, 'span', undefined, 'contribution-rate')
  if (key === active) cell.classList.add('chosen')
  el(cell, 'span', measureLabels[key])
  if (!eligible) {
    el(cell, 'span', 'No data')
    return
  }
  const pct = (100 * hits) / eligible
  el(cell, 'b', [hits, eligible].join(' / '))
  const bar = el(cell, 'span', undefined, 'rate-track')
  bar.setAttribute('aria-hidden', 'true')
  el(
    bar,
    'i',
    undefined,
    concerns.has(key) ? 'review' : 'observed',
  ).style.width = `${pct.toString()}%`
}

/**
 * Summarize the denominator of a contributor's test and documentation rates.
 * @param body - Expanded contributor row.
 * @param row - Evidence for this contributor in the current selection.
 */
function contributionTotals(body: HTMLElement, row: ContributorRow) {
  el(body, 'p', row.author, 'contribution-author')
  const totals = el(body, 'dl', undefined, 'contribution-totals')
  for (const [label, count] of [
    ['Selected', row.changes],
    ['With tests', row.testChanges],
    ['With docs', row.docChanges],
  ] as const) {
    const group = el(totals, 'div')
    el(group, 'dt', label)
    el(group, 'dd', count.toLocaleString())
  }
}

/**
 * Render one supporting revision and its optional correction link.
 * @param parent - Evidence list for the active page.
 * @param evidence - A single eligible observation.
 * @param open - Navigate to the original or corrective commit.
 */
function revision(
  parent: HTMLElement,
  evidence: ContributorRow['examples'][number],
  open: Open,
) {
  const { id, match, date, source, detail } = evidence
  const line = el(parent, 'div', undefined, 'contribution-example')
  const link = el(line, 'button', id.slice(0, 9), 'link mono')
  link.onclick = () => {
    open(id)
  }
  el(line, 'b', match ? 'Observed' : 'Absent')
  el(line, 'span', [date.slice(0, 10), detail].join(' · '))
  if (source) {
    const follow = el(line, 'button', 'Open correction', 'link')
    follow.onclick = () => {
      open(source)
    }
  }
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
  const more = el(body, 'div', undefined, 'contribution-more')
  for (const key of visible) if (key !== metric) rate(more, row, key, metric)
  contributionTotals(body, row)
  if (!row.examples.length) {
    el(body, 'p', `No eligible observations for ${measureLabels[metric]}.`)
    return
  }
  evidenceBrowser(
    body,
    row.examples,
    {
      unit: 'eligible changes',
      positive: 'With this signal',
      negative: 'Without this signal',
      /**
       * Identify observations in the first outcome group.
       * @param item - Individual evidence record.
       * @returns Whether the first outcome applies.
       */
      match: (item) => item.match,
    },
    (parent, records) => {
      for (const evidence of records) revision(parent, evidence, open)
    },
  )
}

/**
 * Show one contributor's score alongside its sample size warning and missing evidence.
 * @param parent - Summary of a collapsed disclosure.
 * @param row - Contributor selected by the pager.
 * @param comparison - Active measure and ranking policy.
 */
function identityCell(
  parent: HTMLElement,
  row: ContributorRow,
  comparison: Comparison,
) {
  const { metric, minimumChanges } = comparison
  const identity = el(parent, 'span', undefined, 'contribution-id')
  const name = row.name || row.author
  el(
    identity,
    'b',
    row.rank === null ? name : `#${row.rank.toString()} · ${name}`,
  )
  const { hits, eligible } = row.rates[metric]
  const pct = eligible ? `${((100 * hits) / eligible).toFixed(1)}%` : 'No data'
  const label =
    eligible < minimumChanges ? 'Small sample' : measureLabels[metric]
  el(identity, 'span', [pct, label].join(' · '))
  if (eligible && (metric === 'tests' || metric === 'docs'))
    el(
      identity,
      'span',
      `${(eligible - hits).toString()} without additions`,
      'contribution-gap',
    )
  if (hits && concerns.has(metric))
    el(identity, 'span', 'Review evidence', 'contribution-gap')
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
  el(parent, 'p', comparisonNote(comparison), 'contribution-note').setAttribute(
    'role',
    'status',
  )
  if (!rows.length)
    el(parent, 'p', 'No individual changes to compare in this selection.')
  const visible = measures.filter(
    (key) => key === metric || rows.some((row) => row.rates[key].eligible),
  )
  parent.style.setProperty('--signal-columns', String(visible.length))
  pages(parent, rows, 'contributor comparisons', (root, row) => {
    const item = el(root, 'details')
    const summary = el(item, 'summary')
    identityCell(summary, row, comparison)
    for (const key of visible) rate(summary, row, key, metric)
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
  const tools = el(root, 'div', undefined, 'row')
  const label = el(tools, 'label', 'Compare by ')
  const select = el(label, 'select')
  for (const key of measures)
    el(select, 'option', measureLabels[key]).value = key
  el(tools, 'small', 'Current selection · Open a row for details')
  const result = el(root, 'div')
  return (rows: Commit[]) => {
    /** Refresh the selected signal without discarding the current filters. */
    function draw() {
      render(
        result,
        compareContributors(
          report,
          rows,
          measures[select.selectedIndex] ?? 'tests',
        ),
        open,
      )
    }
    select.onchange = draw
    draw()
  }
}
