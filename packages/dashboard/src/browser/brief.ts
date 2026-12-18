/** @file Render role-based insight panels, task comparisons and project inventories. */

import { el as add } from './element.js'
import { jump } from './personas.js'
import { showCoupling } from './diagram.js'
import type { Report, Commit, Panel, View } from '@commit-fit/domain'
import { insights, labels, views, type Entry } from '@commit-fit/reporting'
/**
 * Format counts using browser locale conventions.
 * @param value - Numeric count.
 * @returns Localized display text.
 */
const n = (value: number) => value.toLocaleString()
type Results = ReturnType<typeof insights>
type Select = (entry: Entry) => void

/**
 * Append paired experiment context and observed savings.
 * @param card - Destination panel.
 * @param run - Selected replay result.
 */
function experiment(card: HTMLElement, run: Results['experiments'][number]) {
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
    for (const t of trials)
      add(
        card,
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
  }
  for (const m of task.summary)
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
  const { policy, measured, paths, skipped } = results
  if (key === 'matrix')
    add(
      card,
      'small',
      n(measured) +
        ' of ' +
        n(paths) +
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
  if (key === 'coupling' && results.hubs.length)
    showCoupling(card, results.hubs)
  const entries = results.panels[key]
  if (!entries.length) {
    add(
      card,
      'p',
      key === 'experiments'
        ? 'No matched trials. Import with --replay-report.'
        : key === 'evidence'
          ? 'No linked records. Import with --evidence.'
          : 'No matching observations.',
      'empty',
    )
    return
  }
  const list = add(card, 'div', '', 'rank')
  const max = entries.reduce((m, item) => Math.max(m, item.value), 1)
  let start = 0
  const more = add(card, 'button', '', 'link')
  /**
   * Display the next group of results for this panel.
   */
  function show() {
    const end = Math.min(entries.length, start + 5)
    for (const entry of entries.slice(start, end)) {
      const row = add(list, 'button')
      row.disabled = !entry.ids.length
      row.onclick = () => {
        select(entry)
      }
      add(row, 'span', entry.label)
      add(row, 'b', n(entry.value) + (key === 'entropy' ? '%' : ''))
      add(row, 'small', entry.detail)
      add(row, 'i').style.width = String((100 * entry.value) / max) + '%'
      const run = results.experiments[start++]
      if (key === 'experiments' && run) experiment(list, run)
    }
    more.hidden = end === entries.length
    more.textContent = 'Show more · ' + n(entries.length - end) + ' remaining'
  }
  more.onclick = show
  show()
}
/**
 * Create the role switcher and connect insights to the change log.
 * @param root - Report focus section.
 * @param report - Complete report.
 * @param select - Drill-down callback.
 * @param choose - Optional role change handler.
 * @returns A renderer accepting filtered rows and an optional role index.
 */
export function brief(
  root: HTMLElement,
  report: Report,
  select: Select,
  choose?: (index: number) => void,
) {
  const bar = add(root, 'div', '', 'row')
  const chooser = add(bar, 'div', '', 'inline roles')
  chooser.setAttribute('role', 'group')
  chooser.setAttribute('aria-label', 'Report focus')
  const print = add(bar, 'button', 'Print / PDF')
  print.onclick = () => {
    window.print()
  }
  const content = add(root, 'div')
  const roles = [...views, ...(report.reporting?.views ?? [])]
  let active = roles[0]
  let results: Results
  /**
   * Refresh the selected view’s panels and button state.
   * @param view - Active report view.
   */
  function render(view: View) {
    active = view
    for (const [i, b] of [...chooser.children].entries())
      b.setAttribute('aria-pressed', String(roles[i] === active))
    content.replaceChildren()
    add(content, 'p', view.description, 'question').setAttribute(
      'role',
      'status',
    )
    add(
      content,
      'small',
      n(results.nonMerge) +
        ' non-merge changes · ' +
        n(results.paths) +
        ' paths · Select a row to inspect the matching commits.',
    )
    const shortcuts = add(content, 'div', '', 'report-shortcuts')
    add(content, 'div').id = 'exploreRole'
    const grid = add(content, 'div', '', 'plots')
    for (const key of new Set(view.panels)) {
      panel(grid, key, results, select)
      const target = grid.lastElementChild
      const button = add(shortcuts, 'button', labels[key][0])
      button.onclick = () => {
        if (target instanceof HTMLElement) jump(target)
      }
    }
  }
  for (const [index, view] of roles.entries())
    add(chooser, 'button', view.name).onclick = () => {
      if (choose) choose(index)
      else render(view)
    }
  /**
   * Recompute role panels for the current selection.
   * @param rows - Filtered history.
   * @param index - Optional active role index.
   */
  const updateBrief = (rows: Commit[], index?: number) => {
    if (index !== undefined) active = roles[index]
    results = insights(report, rows)
    if (active) render(active)
  }
  return updateBrief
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
      ' · Nearest manifest roots and detected tools. Historical filters apply on other pages.',
  )
  if (!report.projects?.length)
    add(root, 'p', 'No project inventory available.')
  const tools = add(root, 'div', '', 'row tools')
  const search = add(
    add(tools, 'label', 'Search projects, tooling or libraries'),
    'input',
  )
  search.type = 'search'
  const status = add(tools, 'small')
  status.setAttribute('role', 'status')
  status.textContent = n(report.projects?.length ?? 0) + ' projects'
  const counts = new Map<string, number>()
  for (const c of report.commits)
    for (const path of new Set(c.files.map((f) => f.project)))
      if (path) counts.set(path, (counts.get(path) ?? 0) + 1)
  const grid = add(root, 'div', '', 'plots')
  const cards: HTMLElement[] = []
  for (const p of report.projects ?? []) {
    const card = add(grid, 'article', '', 'brief')
    cards.push(card)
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
  search.oninput = () => {
    const term = search.value.trim().toLowerCase()
    let visible = 0
    for (const card of cards) {
      card.hidden = !card.textContent.toLowerCase().includes(term)
      if (!card.hidden) visible++
    }
    status.textContent = n(visible) + ' projects'
  }
}
