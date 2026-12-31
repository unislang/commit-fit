/** @file Render role-based insight panels, task comparisons and contribution evidence. */

import { screenings } from './features/screenings.js'
import { outcomeView } from './outcome-view.js'
export { projects } from './projects.js'
import { compact } from './hotspots.js'
import { pages, paginate } from './pagination.js'
import { el as add } from './element.js'
import { showCoupling } from './diagram.js'
import type {
  Report,
  Commit,
  Panel,
  View,
  TaskResult,
} from '@commit-fit/domain'
import { roleClient } from './role-client.js'
import {
  type FileScope,
  type RoleResult as Results,
  type ExperimentRun,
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
type PanelView = {
  card: HTMLElement
  key: Panel
  results: Results
  select: Select
}

/**
 * Describe a measurement that may be unavailable.
 * @param value - Measured number, or null when unknown.
 * @param missing - Wording used when there is no measurement.
 * @param describe - Wording for a known measurement.
 * @returns The matching description.
 */
function known(
  value: number | null,
  missing: string,
  describe: (value: number) => string,
) {
  return value === null ? missing : describe(value)
}

/**
 * Append paired experiment context and observed savings.
 * @param card - Destination panel.
 * @param run - Selected replay result.
 */
function experiment(card: HTMLElement, run: ExperimentRun) {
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
        known(
          m.medianSaved,
          'No paired result',
          (saved) => n(saved) + ' median saved',
        ) +
        known(m.medianPercent, '', (percent) => ' (' + n(percent) + '%)') +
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
function trialCounts(card: HTMLElement, task: TaskResult) {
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
          known(t.tokens, 'Tokens unknown', (tokens) => n(tokens) + ' tokens'),
          n(t.modelCalls) + ' model calls',
          n(t.toolCalls) + ' tool calls',
          n(t.elapsedMs) + ' ms',
          known(t.complexity, 'CC unknown', (score) => 'CC ' + n(score)),
          n(t.referenceMatch * 100) + '% reference match',
          ...t.failures,
        ].join(' · '),
      )
    })
  }
}
/**
 * Show how many paths the complexity matrix classified and at which thresholds.
 * @param card - Parent report card.
 * @param results - Materialized role projection.
 */
function matrixScope(card: HTMLElement, results: Results) {
  const { policy, measured, paths } = results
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
}
/**
 * Show the commits left out of co-change analysis and the resulting hubs.
 * @param card - Parent report card.
 * @param results - Materialized role projection.
 */
function couplingScope(card: HTMLElement, results: Results) {
  const { policy, skipped, budgetSkipped, hubs } = results
  add(
    card,
    'small',
    n(skipped) +
      ' commits above ' +
      n(policy.cochangeMaxFiles) +
      ' files skipped',
  )
  if (budgetSkipped)
    add(
      card,
      'p',
      'Partial history · ' +
        n(budgetSkipped) +
        ' older commits omitted by the co-change pair budget. Narrow the selection to inspect those changes.',
    )
  if (hubs.length) showCoupling(card, hubs)
}
const scopes = new Map<Panel, (card: HTMLElement, results: Results) => void>([
  ['matrix', matrixScope],
  ['coupling', couplingScope],
])
const emptyHints = new Map<Panel, string>([
  ['experiments', 'No matched trials. Import with --replay-report.'],
  ['evidence', 'No linked records. Import with --evidence.'],
])
/**
 * Show the observation scope and skipped data for file-based comparisons.
 * @param card - Parent report card.
 * @param key - Requested dimension.
 * @param results - Materialized role projection.
 */
function describePanel(card: HTMLElement, key: Panel, results: Results) {
  scopes.get(key)?.(card, results)
}
/**
 * Explain an empty panel and how to supply its data.
 * @param key - Panel kind.
 * @returns Import guidance for linked records, otherwise filter guidance.
 */
function emptyHint(key: Panel) {
  return (
    emptyHints.get(key) ??
    'No matching observations. Check the filters and the measurement criteria above.'
  )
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
    add(card, 'p', emptyHint(key), 'empty')
    return
  }
  rankEntries({ card, key, results, select }, entries, name)
}

/**
 * Explain what a ranked row opens, or describe it when it has no example paths.
 * @param row - Ranked action.
 * @param entry - Evidence row behind the action.
 */
function rowNote(row: HTMLElement, entry: Entry) {
  if (!entry.pathExamples) {
    add(row, 'small', entry.detail)
    return
  }
  if (entry.ids.length) add(row, 'small', 'View commits →')
}
/**
 * Add one ranked action with its value, note and proportional bar.
 * @param view - Active panel and selection callback.
 * @param list - Ranked list for the current page.
 * @param entry - Evidence row behind the action.
 * @param max - Largest value across all pages.
 */
function rankRow(
  view: PanelView,
  list: HTMLElement,
  entry: Entry,
  max: number,
) {
  const row = add(list, 'button')
  row.disabled = !entry.ids.length
  row.onclick = () => {
    view.select(entry)
  }
  add(row, 'span', entry.label)
  add(row, 'b', n(entry.value) + (view.key === 'entropy' ? '%' : ''))
  rowNote(row, entry)
  add(row, 'i').style.width = String((100 * entry.value) / max) + '%'
}
/**
 * Find the replay behind a ranked experiment.
 * @param view - Active panel and its results.
 * @param position - Position of the entry across all pages.
 * @returns The matching run, or nothing outside the experiments panel.
 */
function replayRun(view: PanelView, position: number) {
  if (view.key !== 'experiments') return undefined
  return view.results.comparison?.experiments[position]
}
/**
 * Attach the trial records of a replay below its ranked row.
 * @param list - Ranked list for the current page.
 * @param run - Replay behind the row, if any.
 */
function trialRecords(list: HTMLElement, run: ExperimentRun | undefined) {
  if (!run) return
  const details = add(list, 'details', '', 'trial-records')
  add(details, 'summary', 'Trial records and paired savings')
  experiment(details, run)
}
/**
 * Page ranked items without retaining detached drill-down actions, then list matrix example paths.
 * @param view - Active panel and selection callback.
 * @param entries - Filtered evidence rows.
 * @param name - Visible panel name.
 */
function rankEntries(view: PanelView, entries: Entry[], name: string) {
  const controls = add(view.card, 'div')
  const list = add(view.card, 'div', '', 'rank')
  const max = entries.reduce((m, item) => Math.max(m, item.value), 1)
  paginate(controls, entries, name, { size: 5 }, (rows, start) => {
    list.replaceChildren()
    for (const [index, entry] of rows.entries()) {
      rankRow(view, list, entry, max)
      trialRecords(list, replayRun(view, start + index))
    }
  })
  if (view.key === 'matrix') pathSamples(view.card, entries)
}
/**
 * Show one example path with its file name ahead of its folder.
 * @param details - Disclosure listing the examples.
 * @param path - Exact repository path.
 */
function samplePath(details: HTMLElement, path: string) {
  const item = add(details, 'details')
  const title = add(item, 'summary')
  title.title = path
  const split = path.lastIndexOf('/')
  add(title, 'b', compact(path.slice(split + 1)))
  if (split >= 0) add(title, 'small', compact(path.slice(0, split)))
  add(item, 'code', path)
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
    entry.paths.forEach((path) => {
      samplePath(details, path)
    })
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
      known(results.paths, '', (paths) => ' · ' + n(paths) + ' paths'),
  )
  add(footer, 'button', 'Print / PDF', 'link').onclick = () => {
    window.print()
  }
}
/**
 * Lead with outcome comparisons and diagnostics when the role has them.
 * @param content - Report body.
 * @param results - Active measurements.
 * @param view - Selected role.
 * @param select - Open supporting revisions.
 */
function outcomes(
  content: HTMLElement,
  results: Results,
  view: View,
  select: Select,
) {
  const { comparison } = results
  if (!comparison) return
  outcomeView(
    content,
    comparison,
    view.panels.includes('experiments'),
    (label, ids) => {
      select({ label, ids, value: ids.length, detail: '' })
    },
  )
  screenings(content, comparison.diagnostics, select)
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
  outcomes(content, results, view, select)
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
