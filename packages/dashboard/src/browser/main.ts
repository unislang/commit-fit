/** @file Validate embedded data and coordinate shared repository dashboard interactions. */

import { languagePicker, number, text } from './locale.js'
import { showGrade } from './grade.js'
import { repositoryGrade } from '@commit-fit/reporting'
import { timeExplorer } from './trends.js'
import { pageNavigation } from './navigation.js'
import { showHealth } from './health.js'
import { loadHistory } from './history-loader.js'
import { portfolioSchema, type Portfolio } from '@commit-fit/domain'
import { showPortfolio } from './portfolio.js'
import { explorer } from './explorer.js'
import { brief, projects } from './brief.js'
import { changeLog } from './change-log.js'
import { showActivity } from './activity-banner.js'
import { reportSchema, type Report, type Commit } from '@commit-fit/domain'
import { el, requiredElement, button } from './element.js'
import { overview, signed } from './visualization/overview.js'
import { selection } from './application/selection.js'
import { routing } from './application/routing.js'
import { story } from './story.js'

// Declared before the snapshot is read because a small report mounts synchronously.
const rolePages = new Set(['reports', 'trends'])
const lazySections = new Map([
  ['health', mountHealth],
  ['projects', mountProjects],
])
/**
 * Take the embedded snapshot text and release its script element.
 * @returns Serialized snapshot.
 * @throws For missing data.
 */
function embedded() {
  const source = document.getElementById('report')
  if (!source?.textContent) throw Error('Missing report')
  const content = source.textContent
  source.remove()
  source.textContent = ''
  return content
}
/**
 * Recognize a header whose commits arrive in separate history blocks.
 * @param payload - Unvalidated snapshot.
 * @returns Whether the history must be loaded progressively.
 */
function streamed(payload: unknown): payload is object {
  return typeof payload === 'object' && payload !== null && 'history' in payload
}
/**
 * Accept a portfolio first and otherwise require a repository report.
 * @param payload - Unvalidated snapshot.
 * @returns Validated snapshot.
 * @throws For schema violations.
 */
function validated(payload: unknown) {
  const portfolio = portfolioSchema.safeParse(payload)
  return portfolio.success ? portfolio.data : reportSchema.parse(payload)
}
/**
 * Parse the embedded snapshot in a short-lived scope so its source and unvalidated
 * object graph can be collected before initializing charts.
 * @throws For missing data, invalid JSON or schema violations.
 */
function snapshot() {
  const payload: unknown = JSON.parse(embedded())
  if (streamed(payload)) {
    void loadHistory(payload, start)
    return
  }
  start(validated(payload))
}
languagePicker(document, (url) => {
  location.assign(url)
})
snapshot()

/**
 * Find the region and role chooser that a portfolio reuses.
 * @returns Main region and role chooser.
 * @throws When either control is missing.
 */
function portfolioControls() {
  const root = document.querySelector('main')
  const role = document.querySelector('#persona')
  if (!root || !(role instanceof HTMLSelectElement))
    throw Error('Missing portfolio controls')
  return { root, role }
}
/**
 * Replace the repository layout with the portfolio heading and cards.
 * @param data - Validated portfolio.
 * @throws When required portfolio controls are missing.
 */
function mountPortfolio(data: Portfolio) {
  const { root, role } = portfolioControls()
  document.title = 'Repository portfolio · Commit Fit'
  document.querySelector('nav')?.remove()
  document.querySelector('header')?.classList.add('portfolio-header')
  root.replaceChildren()
  const heading = el(root, 'div', undefined, 'heading')
  el(heading, 'h1', 'Repository portfolio')
  el(heading, 'label', 'View as', 'inline persona').append(role)
  el(heading, 'small', data.generated.slice(0, 10))
  showPortfolio(root, role, data)
}
/** Bind in-page navigation when the header bar and main region exist. */
function bindNavigation() {
  const bar = document.querySelector('header .top')
  const content = document.querySelector('main')
  if (bar instanceof HTMLElement && content) pageNavigation(bar, content)
}
/**
 * Mount the controls for the selected report format.
 * @param data - Validated snapshot.
 * @throws When required dashboard elements are missing.
 */
function start(data: Report | Portfolio) {
  if ('repositories' in data) mountPortfolio(data)
  else render(data)
  bindNavigation()
}

type Actions = ReturnType<typeof selection>
type Routes = ReturnType<typeof routing>
type Views = {
  data: Report
  actions: Actions
  map: ReturnType<typeof explorer>
  drawOverview: ReturnType<typeof overview>
  drawStory: ReturnType<typeof story>
  drawReport: ReturnType<typeof brief>
  drawLog?: ReturnType<typeof changeLog> | undefined
  trends?: ReturnType<typeof timeExplorer>
}
/**
 * Bind the selection recovery action and repository-wide grade.
 * @param data - Complete repository snapshot.
 * @param actions - Selection commands.
 * @throws For malformed dashboard controls.
 */
function configure(data: Report, actions: Actions) {
  const { reset, drill } = actions
  showActivity(requiredElement('#recency'), data)
  requiredElement('#repo').textContent =
    data.repo + ' / ' + data.head.slice(0, 9)
  requiredElement('#provider').textContent =
    data.provider + ' · ' + data.generated.slice(0, 10)

  const clearSelection = button('#selection-empty button')
  const scanned = data.commits.length > 0
  requiredElement('#empty-title').textContent = scanned
    ? 'No commits match this selection'
    : 'No commits in this report'
  requiredElement('#selection-empty p').textContent = scanned
    ? 'Remove a filter or clear the selection to see all scanned commits.'
    : 'Scan a branch with commit history and open the new report.'
  clearSelection.hidden = !scanned
  clearSelection.onclick = () => {
    reset()
    requiredElement('#title').focus()
  }
  showGrade(requiredElement('#grade'), repositoryGrade(data), (label, ids) => {
    reset()
    drill(label, ids)
  })
}
/**
 * Open a single revision with the shared selection.
 * @param actions - Selection commands.
 * @param id - Exact revision identifier.
 */
function openDiff(actions: Actions, id: string) {
  actions.drill('Commit ' + id.slice(0, 9), [id])
}
/**
 * Mount the health checks with a link from each finding to its revision.
 * @param section - Empty health region.
 * @param views - Report controllers.
 */
function mountHealth(section: HTMLElement, views: Views) {
  const { actions, data } = views
  showHealth(section, data, (id) => {
    actions.reset()
    openDiff(actions, id)
  })
}
/**
 * Mount the project list with a link from each project to its overview.
 * @param section - Empty projects region.
 * @param views - Report controllers.
 */
function mountProjects(section: HTMLElement, views: Views) {
  const { actions, data } = views
  projects(section, data, (project) => {
    actions.reset()
    actions.filter('Project', project)
    location.hash = '#overview'
  })
}
/**
 * Fill a one-time section on its first visit.
 * @param views - Report controllers.
 * @param page - Destination route.
 * @throws When the destination region is missing.
 */
function mountLazy(views: Views, page: string) {
  const section = requiredElement('#' + page)
  const mount = lazySections.get(page)
  if (mount && !section.childElementCount) mount(section, views)
}
/**
 * Dispose the change log so a hidden page holds no rows.
 * @param views - Report controllers.
 */
function releaseLog(views: Views) {
  views.drawLog?.dispose()
  views.drawLog = undefined
}
/**
 * Release a hidden log and lazily mount one-time sections.
 * @param views - Report controllers.
 * @param page - Destination route.
 * @throws When the destination region is missing.
 */
function activate(views: Views, page: string) {
  const { actions } = views
  const changes = page === 'changes'
  actions.showRoleFilters(rolePages.has(page))
  actions.syncReviewScope()
  if (!changes) actions.clearFocus()
  mountLazy(views, page)
  if (!changes) releaseLog(views)
  actions.update()
}
/**
 * Render the active role after its filtered report has arrived.
 * @param views - Mounted report views.
 * @param routes - Active navigation.
 * @param rows - Selected revisions.
 */
function presentRole(views: Views, routes: Routes, rows: Commit[]) {
  const { persona, roles } = routes
  const {
    map,
    drawReport,
    actions: { fileScope },
  } = views
  const back = document.querySelector('.portfolio-back')
  if (back) back.setAttribute('href', '../../index.html' + persona.value)
  if (!requiredElement('#reports').hidden) {
    const index = persona.selectedIndex - 1
    drawReport(
      rows,
      index,
      () => {
        map(
          requiredElement('#exploreRole'),
          rows.filter((c) => c.parents.length < 2 && !c.diffUnavailable),
          roles[index],
        )
      },
      fileScope(),
    )
    requiredElement('#reportsLink').setAttribute('href', persona.value)
  }
}
/**
 * Compute the active chart only while visible and release playback on exit.
 * @param views - Report controllers.
 * @param rows - Filtered history.
 */
function presentTrends(views: Views, rows: Commit[]) {
  if (requiredElement('#trends').hidden) {
    views.trends?.pause()
    return
  }
  mountedTrends(views).update(rows)
}
/**
 * Mount the time explorer on first use.
 * @param views - Report controllers.
 * @returns Time explorer controller.
 */
function mountedTrends(views: Views) {
  views.trends ??= timeExplorer(requiredElement('#trends'), views.actions.drill)
  return views.trends
}
/**
 * Hide the empty-selection notice on pages that do not depend on a selection.
 * @param rows - Selected revisions.
 */
function presentEmpty(rows: Commit[]) {
  requiredElement('#selection-empty').hidden =
    rows.length > 0 ||
    !requiredElement('#health').hidden ||
    !requiredElement('#projects').hidden
}
/**
 * Draw the overview story and activity map only while visible.
 * @param views - Mounted report views.
 * @param rows - Selected revisions.
 */
function presentOverview(views: Views, rows: Commit[]) {
  if (requiredElement('#overview').hidden) return
  views.map(requiredElement('#exploreHome'), rows)
  views.drawOverview(rows)
  views.drawStory(rows)
}
/**
 * Publish how much of the history the selection covers.
 * @param views - Mounted report views.
 * @param routes - Active navigation.
 * @param rows - Selected revisions.
 */
function presentCount(views: Views, routes: Routes, rows: Commit[]) {
  requiredElement('#navCount').textContent = number(rows.length)
  const count = text('resultCount', {
    selected: rows.length,
    total: views.data.commits.length,
  })
  requiredElement('#results').textContent = count
  routes.reportScope.textContent = text('filtersCount', { count })
}
/**
 * Mount the change log on first use.
 * @param views - Mounted report views.
 * @returns Change log renderer.
 */
function mountedLog(views: Views) {
  views.drawLog ??= changeLog(
    requiredElement('#log'),
    button('#more'),
    views.data.evidence ?? [],
    signed,
  )
  return views.drawLog
}
/**
 * Draw the change log only while visible.
 * @param views - Mounted report views.
 * @param rows - Selected revisions.
 */
function presentLog(views: Views, rows: Commit[]) {
  if (requiredElement('#changes').hidden) return
  mountedLog(views)(rows, views.actions.focused())
}
/**
 * Synchronize the current route with the selected data.
 * @param views - Mounted report views.
 * @param routes - Active navigation.
 * @param rows - Selected revisions.
 */
function present(views: Views, routes: Routes, rows: Commit[]) {
  presentEmpty(rows)
  presentRole(views, routes, rows)
  presentOverview(views, rows)
  presentTrends(views, rows)
  presentCount(views, routes, rows)
  presentLog(views, rows)
}

/**
 * Defer action lookups until the user interacts with a mounted chart.
 * @param data - Repository report.
 * @param getActions - Reader for selection commands.
 * @returns Overview renderer.
 * @throws For invalid dashboard controls.
 */
function bindOverview(data: Report, getActions: () => Actions) {
  return overview(
    data,
    (key, value) => {
      getActions().filter(key, value)
    },
    (id) => {
      openDiff(getActions(), id)
    },
    (id) => {
      getActions().find(id)
    },
    () => {
      getActions().browseFiles()
    },
  )
}
/**
 * Bind shared navigation, filters and report views before the first route.
 * @param data - Repository report.
 * @throws When required dashboard controls are missing.
 */
function render(data: Report) {
  const drawOverview = bindOverview(data, () => actions)
  const actions = selection(
    data,
    (rows) => {
      present(views, routes, rows)
    },
    () => {
      views.drawReport.cancel()
    },
  )
  configure(data, actions)
  const views: Views = {
    data,
    actions,
    drawOverview,
    drawStory: story(actions.drill),
    map: explorer(data, actions.drill),
    drawReport: brief(requiredElement('#reports'), data, (entry) => {
      actions.drill(entry.label, entry.ids)
    }),
  }
  const routes = routing(data, (page) => {
    activate(views, page)
  })
  routes.route()
}
