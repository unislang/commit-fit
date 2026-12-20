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
  el(cell, 'b', String(hits) + ' / ' + String(eligible))
  const bar = el(cell, 'span', undefined, 'rate-track')
  bar.setAttribute('aria-hidden', 'true')
  el(
    bar,
    'i',
    undefined,
    concerns.has(key) ? 'review' : 'observed',
  ).style.width = String(pct) + '%'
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
  if (!row.examples.length) {
    el(body, 'p', 'No eligible observations for ' + measureLabels[metric] + '.')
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
      for (const e of records) {
        const line = el(parent, 'div', undefined, 'contribution-example')
        const link = el(line, 'button', e.id.slice(0, 9), 'link mono')
        link.onclick = () => {
          open(e.id)
        }
        el(line, 'b', e.match ? 'Observed' : 'Absent')
        el(line, 'span', e.date.slice(0, 10) + ' · ' + e.detail)
        if (e.source) {
          const id = e.source
          const follow = el(line, 'button', 'Open correction', 'link')
          follow.onclick = () => {
            open(id)
          }
        }
      }
    },
  )
}

/**
 * Show available observations even when ranking would be misleading.
 * @param parent - Paged result list.
 * @param comparison - One selection with a minimum evidence threshold.
 * @param open - Navigate to the original revision or a corrective change.
 */
function render(parent: HTMLElement, comparison: Comparison, open: Open) {
  parent.replaceChildren()
  const { metric, rows, minimumChanges } = comparison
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
    const identity = el(summary, 'span', undefined, 'contribution-id')
    el(
      identity,
      'b',
      (row.rank === null ? '' : '#' + String(row.rank) + ' · ') +
        (row.name || row.author),
    )
    const count = row.rates[metric]
    const pct = count.eligible
      ? ((100 * count.hits) / count.eligible).toFixed(1) + '%'
      : 'No data'
    el(
      identity,
      'span',
      pct +
        ' · ' +
        (count.eligible < minimumChanges
          ? 'Small sample'
          : measureLabels[metric]),
    )
    if (count.eligible && (metric === 'tests' || metric === 'docs'))
      el(
        identity,
        'span',
        String(count.eligible - count.hits) + ' without additions',
        'contribution-gap',
      )
    if (count.hits && concerns.has(metric))
      el(identity, 'span', 'Review evidence', 'contribution-gap')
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
