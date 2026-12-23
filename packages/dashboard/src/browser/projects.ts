/** @file Search a repository inventory and drill into one project without mounting every card. */
import type { Report } from '@commit-fit/domain'
import { el as add } from './element.js'
import { paginate } from './pagination.js'
import { jump } from './personas.js'
import { projectTree } from './project-tree.js'
import { number as n } from './locale.js'
type Projects = NonNullable<Report['projects']>
type Select = (project: string) => void
/**
 * Create the search controls and project tree.
 * @param root - Project section.
 * @param report - Repository inventory and changes.
 * @returns Stable project view handles.
 */
function projectView(root: HTMLElement, report: Report) {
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

  const controls = add(root, 'div')
  const layout = add(root, 'div', '', 'project-layout')
  const tree = add(layout, 'section', '', 'project-tree')
  tree.setAttribute('aria-label', 'Repository structure')
  const grid = add(layout, 'div', '', 'plots')

  return { notice, tools, search, status, controls, layout, tree, grid }
}
type View = ReturnType<typeof projectView>
/**
 * Fill one page with cards for the selected branch.
 * @param view - Mounted controls.
 * @param matches - Matching projects.
 * @param counts - Commit counts keyed by project.
 * @param select - Open a project.
 */
function cards(
  view: View,
  matches: Projects,
  counts: ReadonlyMap<string, number>,
  select: Select,
) {
  const { status, controls, grid } = view
  status.textContent =
    n(matches.length) + (matches.length === 1 ? ' project' : ' projects')
  paginate(controls, matches, 'projects', { size: 12 }, (rows) => {
    grid.replaceChildren()

    for (const p of rows) projectCard(grid, p, counts.get(p.root) ?? 0, select)
  })
}
/**
 * Show one project's manifest information and navigation action.
 * @param grid - Container for the current page.
 * @param p - Project metadata.
 * @param count - Number of matching changes.
 * @param select - Open a project.
 */
function projectCard(
  grid: HTMLElement,
  p: Projects[number],
  count: number,
  select: Select,
) {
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
/**
 * Distinguish an empty inventory from an empty search.
 * @param view - Mounted controls.
 * @param report - Scanned repository.
 * @param draw - Restore the full inventory.
 */
function projectNotice(view: View, report: Report, draw: () => void) {
  const { tools, notice, search } = view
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

/**
 * Search all project attributes before paginating.
 * @param projects - All project roots.
 * @param term - Normalized search query.
 * @returns Matching inventory entries.
 */
function matching(projects: Projects, term: string) {
  return projects.filter(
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
  const view = projectView(root, report)
  const { notice, search, layout, tree, grid } = view
  const counts = new Map<string, number>()
  for (const c of report.commits)
    for (const path of new Set(c.files.map((f) => f.project ?? '.')))
      if (path) counts.set(path, (counts.get(path) ?? 0) + 1)

  /**
   * Search project metadata before mounting the current page of cards.
   */
  function draw() {
    const term = search.value.trim().toLowerCase()

    const matches = matching(report.projects ?? [], term)
    notice.hidden = matches.length > 0
    layout.hidden = !matches.length
    notice.replaceChildren()
    if (!matches.length) projectNotice(view, report, draw)
    projectTree(
      tree,
      matches.map((project) => project.root),
      (path) => {
        const branch = path ? matches.filter((p) => p.root === path) : matches
        cards(view, branch, counts, select)
        if (path && window.matchMedia('(max-width: 840px)').matches) jump(grid)
      },
    )
    cards(view, matches, counts, select)
  }

  search.oninput = draw
  draw()
}
