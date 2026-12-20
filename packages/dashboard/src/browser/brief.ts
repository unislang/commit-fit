/** @file Render role-based insight panels, task comparisons and project inventories. */

import { screenings } from './features/screenings.js'
import { outcomeView } from './outcome-view.js'
import { projectTree } from './project-tree.js'
import { jump } from './personas.js'
import { compact } from './hotspots.js'
import { pages, paginate } from './pagination.js'
import { el as add } from './element.js'
import { showCoupling } from './diagram.js'
import type { Report, Commit, Panel } from '@commit-fit/domain'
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
  for (const variant of ['baseline', 'candidate']) {
    const trials = task.trials.filter((t) => t.variant === variant)
    add(
      card,
      'p',
      variant +
        ' · ' +
        n(trials.filter((t) => t.acceptance).length) +
        ' / ' +
        n(trials.length) +
        ' passed',
    )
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
  if (key === 'matrix') pathSamples(card, entries)
}

/**
 * Keep long paths out of matrix tiles and preserve names containing separators.
 * @param card - Matrix panel.
 * @param entries - Classified groups with up to three example paths each.
 */
function pathSamples(card: HTMLElement, entries: Entry[]) {
  const groups = entries.filter((entry) => entry.pathExamples?.length)
  if (!groups.length) return
  const details = add(card, 'details', '', 'matrix-paths')
  add(details, 'summary', 'Explore example paths')
  for (const entry of groups) {
    add(details, 'h3', entry.label)
    for (const path of entry.pathExamples ?? []) {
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
        ready?.()
      },
      scope,
    )
  }
  return Object.assign(render, { cancel: client.cancel })
}

/**
 * Display project roots with inferred tooling and manifest coverage.
 * @param root - Project section.
 * @param report - Repository report.
 * @param select - Callback filtering by project root.
 */
export function projects(
  root: HTMLElement,
  report: Report,
  select: (project: string) => void,
) {
  add(
    root,
    'p',
    'Snapshot at ' +
      report.head.slice(0, 9) +
      ' · Projects use their nearest manifest.',
  )
  const notice = add(root, 'div', '', 'empty-state')
  notice.hidden = true
  const tools = add(root, 'div', '', 'row tools')
  const search = add(
    add(tools, 'label', 'Search projects, tooling or libraries'),
    'input',
  )
  search.type = 'search'
  const status = add(tools, 'small')
  status.setAttribute('role', 'status')
  const counts = new Map<string, number>()
  for (const c of report.commits)
    for (const path of new Set(c.files.map((f) => f.project ?? '.')))
      if (path) counts.set(path, (counts.get(path) ?? 0) + 1)
  const controls = add(root, 'div')
  const layout = add(root, 'div', '', 'project-layout')
  const tree = add(layout, 'section', '', 'project-tree')
  tree.setAttribute('aria-label', 'Repository structure')
  const grid = add(layout, 'div', '', 'plots')
  /**
   * Search project metadata before mounting the current page of cards.
   */
  function draw() {
    const term = search.value.trim().toLowerCase()
    const matches = (report.projects ?? []).filter(
      (p) =>
        !term ||
        [
          p.root === '.' ? 'Repository root' : p.root,
          ...p.ecosystems,
          ...p.managers,
          ...p.tools,
          ...p.manifests,
          ...p.libraries,
          ...p.unparsed,
        ].some((value) => value.toLowerCase().includes(term)),
    )
    notice.hidden = matches.length > 0
    layout.hidden = !matches.length
    notice.replaceChildren()
    if (!matches.length) projectNotice()
    projectTree(
      tree,
      matches.map((project) => project.root),
      (path) => {
        cards(
          path ? matches.filter((project) => project.root === path) : matches,
        )
        if (path && window.matchMedia('(max-width: 840px)').matches) jump(grid)
      },
    )
    cards(matches)
  }
  /**
   * Display the current inventory branch and its change actions.
   * @param matches - Projects matched by search and tree selection.
   */
  function cards(matches: NonNullable<Report['projects']>) {
    status.textContent =
      n(matches.length) + (matches.length === 1 ? ' project' : ' projects')
    paginate(controls, matches, 'projects', { size: 12 }, (rows) => {
      grid.replaceChildren()
      for (const p of rows) {
        const card = add(grid, 'article', '', 'brief')
        add(card, 'h2', p.root === '.' ? 'Repository root' : p.root)
        add(card, 'p', [...p.ecosystems, ...p.managers, ...p.tools].join(' · '))
        add(card, 'small', p.manifests.join(' · '))
        if (p.libraries.length)
          add(card, 'p', 'Declarations · ' + p.libraries.join(', '))
        if (p.unparsed.length)
          add(
            card,
            'small',
            'Dependency details unavailable · ' + p.unparsed.join(', '),
            'warn',
          )
        const count = counts.get(p.root) ?? 0
        const button = add(card, 'button', 'Explore changes (' + n(count) + ')')
        button.disabled = count === 0
        button.setAttribute(
          'aria-label',
          'Explore changes (' + n(count) + ') for ' + p.root,
        )
        button.onclick = () => {
          select(p.root)
        }
      }
    })
  }
  /** Explain missing inventory separately from a project search with no matches. */
  function projectNotice() {
    if (!report.projects?.length) {
      tools.hidden = true
      add(notice, 'h2', 'No project inventory available')
      add(
        notice,
        'p',
        'Scan a revision with supported project manifests to see project roots and tooling.',
      )
      return
    }
    add(notice, 'h2', 'No matching projects')
    add(notice, 'p', 'Try a project path, library or package manager.')
    add(notice, 'button', 'Clear project search', 'action-button').onclick =
      () => {
        search.value = ''
        draw()
        search.focus()
      }
  }
  search.oninput = draw
  draw()
}
