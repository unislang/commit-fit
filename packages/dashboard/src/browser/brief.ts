/** @file Render role-based insight panels, task comparisons and contribution evidence. */

import { screenings } from './features/screenings.js'
import { outcomeView } from './outcome-view.js'
export { projects } from './projects.js'
import { compact } from './hotspots.js'
import { pages, paginate } from './pagination.js'
import { el as add } from './element.js'
import { showCoupling } from './diagram.js'
import type { Report, Commit, Panel, View } from '@commit-fit/domain'
import { roleClient } from './role-client.js'
import {
  type FileScope,
  type RoleResult as Results,
  type Comparison,
  labels,
  views,
  type Entry,
} from '@commit-fit/reporting'
/**
 * Format counts using browser locale conventions.
 * @param value - Numeric count.
 * @returns Localized display text.
 */
const n = (value: number) => value.toLocaleString()

type Select = (entry: Entry) => void

/**
 * Append paired experiment context and observed savings.
 * @param card - Destination panel.
 * @param run - Selected replay result.
 */
function experiment(card: HTMLElement, run: Comparison['experiments'][number]) {
  const { task, provider, generated, baselineHash, candidateHash } = run
  add(
    card,
    'small',
    [
      provider,
      generated.slice(0, 10),
      baselineHash.slice(0, 9) + ' → ' + candidateHash.slice(0, 9),
    ].join(' · '),
  )
  trialCounts(card, task)
  for (const m of run.outcomes.summary)
    add(
      card,
      'p',
      m.metric +
        ' · ' +
        (m.medianSaved === null
          ? 'No paired result'
          : n(m.medianSaved) + ' median saved') +
        (m.medianPercent === null ? '' : ' (' + n(m.medianPercent) + '%)') +
        ' · ' +
        n(m.pairs) +
        ' pairs · ' +
        n(m.wins) +
        ' wins / ' +
        n(m.losses) +
        ' losses',
    )
}

/**
 * Show pass counts and trial details independently for each variant.
 * @param card - Destination experiment panel.
 * @param task - Linked task with trial records.
 */
function trialCounts(
  card: HTMLElement,
  task: Comparison['experiments'][number]['task'],
) {
  for (const variant of ['baseline', 'candidate']) {
    const trials = task.trials.filter((t) => t.variant === variant)
    const passed = n(trials.filter((t) => t.acceptance).length)
    add(card, 'p', `${variant} · ${passed} / ${n(trials.length)} passed`)
    pages(card, trials, variant + ' trials', (target, t) => {
      add(
        target,
        'small',
        [
          t.acceptance ? 'Passed' : 'Failed',
          t.tokens === null ? 'Tokens unknown' : n(t.tokens) + ' tokens',
          n(t.modelCalls) + ' model calls',
          n(t.toolCalls) + ' tool calls',
          n(t.elapsedMs) + ' ms',
          t.complexity === null ? 'CC unknown' : 'CC ' + n(t.complexity),
          n(t.referenceMatch * 100) + '% reference match',
          ...t.failures,
        ].join(' · '),
      )
    })
  }
}
/**
 * Show the observation scope and skipped data for file-based comparisons.
 * @param card - Parent report card.
 * @param key - Requested dimension.
 * @param results - Materialized role projection.
 */
function describePanel(card: HTMLElement, key: Panel, results: Results) {
  const { policy, measured, paths, skipped } = results
  if (key === 'matrix')
    add(
      card,
      'small',
      n(measured) +
        ' of ' +
        n(paths ?? 0) +
        ' paths classified · ≥ ' +
        n(policy.frequentChanges) +
        ' changes · ≥ ' +
        n(policy.functionComplexity) +
        ' CC',
    )
  if (key === 'coupling')
    add(
      card,
      'small',
      n(skipped) +
        ' commits above ' +
        n(policy.cochangeMaxFiles) +
        ' files skipped',
    )
  if (key === 'coupling' && results.budgetSkipped)
    add(
      card,
      'p',
      'Partial history · ' +
        n(results.budgetSkipped) +
        ' older commits omitted by the co-change pair budget. Narrow the selection to inspect those changes.',
    )
  if (key === 'coupling' && results.hubs.length)
    showCoupling(card, results.hubs)
}
/**
 * Build a paged insight panel with links to supporting changes.
 * @param grid - Panel grid.
 * @param key - Panel kind.
 * @param results - Computed insights.
 * @param select - Callback opening a selected entry.
 */
function panel(
  grid: HTMLElement,
  key: Panel,
  results: Results,
  select: Select,
) {
  const [name, description] = labels[key]
  const card = add(grid, 'article', '', 'brief ' + key)
  card.id = 'report-' + key
  add(card, 'h2', name)
  add(card, 'small', description)
  describePanel(card, key, results)
  const entries = results.panels[key] ?? []
  if (!entries.length) {
    add(
      card,
      'p',
      key === 'experiments'
        ? 'No matched trials. Import with --replay-report.'
        : key === 'evidence'
          ? 'No linked records. Import with --evidence.'
          : 'No matching observations. Check the filters and the measurement criteria above.',
      'empty',
    )
    return
  }
  rankEntries({ card, key, results, select }, entries, name)
  if (key === 'matrix') pathSamples(card, entries)
}

/**
 * Page ranked items without retaining detached drill-down actions.
 * @param view - Active panel and selection callback.
 * @param entries - Filtered evidence rows.
 * @param name - Visible panel name.
 */
function rankEntries(
  view: { card: HTMLElement; key: Panel; results: Results; select: Select },
  entries: Entry[],
  name: string,
) {
  const { card, key, results, select } = view
  const controls = add(card, 'div')
  const list = add(card, 'div', '', 'rank')
  const max = entries.reduce((m, item) => Math.max(m, item.value), 1)
  paginate(controls, entries, name, { size: 5 }, (rows, start) => {
    list.replaceChildren()
    for (const [index, entry] of rows.entries()) {
      const row = add(list, 'button')
      row.disabled = !entry.ids.length
      row.onclick = () => {
        select(entry)
      }
      add(row, 'span', entry.label)
      add(row, 'b', n(entry.value) + (key === 'entropy' ? '%' : ''))
      if (entry.pathExamples) {
        if (entry.ids.length) add(row, 'small', 'View commits →')
      } else add(row, 'small', entry.detail)
      add(row, 'i').style.width = String((100 * entry.value) / max) + '%'
      const run = results.comparison?.experiments[start + index]
      if (key === 'experiments' && run) {
        const details = add(list, 'details', '', 'trial-records')
        add(details, 'summary', 'Trial records and paired savings')
        experiment(details, run)
      }
    }
  })
}
/**
 * Keep long paths out of matrix tiles and preserve names containing separators.
 * @param card - Matrix panel.
 * @param entries - Classified groups with up to three example paths each.
 */
function pathSamples(card: HTMLElement, entries: Entry[]) {
  const groups = entries.flatMap(({ label, pathExamples }) =>
    pathExamples?.length ? [{ label, paths: pathExamples }] : [],
  )
  if (!groups.length) return
  const details = add(card, 'details', '', 'matrix-paths')
  add(details, 'summary', 'Explore example paths')
  for (const entry of groups) {
    add(details, 'h3', entry.label)
    for (const path of entry.paths) {
      const item = add(details, 'details')
      const title = add(item, 'summary')
      title.title = path
      const split = path.lastIndexOf('/')
      add(title, 'b', compact(path.slice(split + 1)))
      if (split >= 0) add(title, 'small', compact(path.slice(0, split)))
      add(item, 'code', path)
    }
  }
}
/**
 * Add reporting scope and print controls.
 * @param content - Report body.
 * @param results - Active measurements.
 * @param view - Role-specific guidance.
 */
function footerFor(content: HTMLElement, results: Results, view: View) {
  const footer = add(content, 'div', '', 'row report-footer')
  const notes = add(footer, 'details')
  add(notes, 'summary', 'About this report')
  add(notes, 'p', view.description)
  add(
    notes,
    'small',
    n(results.nonMerge) +
      ' non-merge changes' +
      (results.paths === null ? '' : ' · ' + n(results.paths) + ' paths'),
  )
  add(footer, 'button', 'Print / PDF', 'link').onclick = () => {
    window.print()
  }
}
/**
 * Replace the loading state with the most recent query result.
 * @param content - Report body.
 * @param results - Active measurements.
 * @param view - Selected role.
 * @param select - Open supporting revisions.
 */
function displayRole(
  content: HTMLElement,
  results: Results,
  view: View,
  select: Select,
) {
  content.replaceChildren()
  if (results.comparison) {
    outcomeView(
      content,
      results.comparison,
      view.panels.includes('experiments'),
      (label, ids) => {
        select({ label, ids, value: ids.length, detail: '' })
      },
    )
    screenings(content, results.comparison.diagnostics, select)
  }
  const grid = add(content, 'div', '', 'plots')
  const panels = [...new Set(view.panels)]
  for (const key of panels.slice(0, 2)) panel(grid, key, results, select)
  add(grid, 'div').id = 'exploreRole'
  for (const key of panels.slice(2)) panel(grid, key, results, select)

  footerFor(content, results, view)
}
/**
 * Connect the selected role’s insights to the change log.
 * @param root - Report focus section.
 * @param report - Complete report.
 * @param select - Drill-down callback.
 * @returns A renderer accepting filtered rows and an optional role index.
 */
export function brief(root: HTMLElement, report: Report, select: Select) {
  const content = add(root, 'div')
  const client = roleClient(report)
  const roles = [...views, ...(report.reporting?.views ?? [])]
  /**
   * Refresh the active role with the same selection used by the history explorer.
   * @param rows - Filtered history.
   * @param index - Role index in the default and configured view list.
   * @param ready - Attach interactive charts once the latest result is ready.
   * @param scope - Project and language constraints for file totals.
   */
  const render = (
    rows: Commit[],
    index = 0,
    ready?: () => void,
    scope?: FileScope,
  ) => {
    const view = roles[index]
    content.replaceChildren()
    if (!view) return
    add(content, 'p', 'Preparing role report…').setAttribute('role', 'status')
    client.read(
      rows,
      view,
      (results) => {
        displayRole(content, results, view, select)
        ready?.()
      },
      scope,
    )
  }
  return Object.assign(render, { cancel: client.cancel })
}
