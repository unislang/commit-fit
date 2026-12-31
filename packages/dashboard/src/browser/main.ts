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
/**
 * Parse the embedded snapshot in a short-lived scope so its source and unvalidated
 * object graph can be collected before initializing charts.
 * @throws For missing data, invalid JSON or schema violations.
 */
function snapshot() {
  const source = document.getElementById('report')
  if (!source?.textContent) throw Error('Missing report')
  const payload: unknown = JSON.parse(source.textContent)
  source.remove()
  source.textContent = ''
  if (payload && typeof payload === 'object' && 'history' in payload) {
    void loadHistory(payload, start)
    return
  }
  const portfolio = portfolioSchema.safeParse(payload)
  start(portfolio.success ? portfolio.data : reportSchema.parse(payload))
}
languagePicker(document, (url) => {
  location.assign(url)
})
snapshot()

/**
 * Mount the controls for the selected report format.
 * @param data - Validated snapshot.
 * @throws When required dashboard elements are missing.
 */
function start(data: Report | Portfolio) {
  if ('repositories' in data) {
    const root = document.querySelector('main')
    const role = document.querySelector('#persona')
    if (!root || !(role instanceof HTMLSelectElement))
      throw Error('Missing portfolio controls')
    document.title = 'Repository portfolio · Commit Fit'
    document.querySelector('nav')?.remove()
    document.querySelector('header')?.classList.add('portfolio-header')
    root.replaceChildren()
    const heading = el(root, 'div', undefined, 'heading')
    el(heading, 'h1', 'Repository portfolio')
    el(heading, 'label', 'View as', 'inline persona').append(role)
    el(heading, 'small', data.generated.slice(0, 10))
    showPortfolio(root, role, data)
  } else render(data)
  const bar = document.querySelector('header .top')
  const content = document.querySelector('main')
  if (bar instanceof HTMLElement && content) pageNavigation(bar, content)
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
 * Release a hidden log and lazily mount one-time sections.
 * @param views - Report controllers.
 * @param page - Destination route.
 */
function activate(views: Views, page: string) {
  const { actions, data } = views
  const {
    showRoleFilters,
    syncReviewScope,
    clearFocus,
    filter,
    reset,
    update,
  } = actions
  showRoleFilters(page === 'reports' || page === 'trends')
  syncReviewScope()
  const changes = page === 'changes'
  if (!changes) clearFocus()
  const section = requiredElement('#' + page)
  if (page === 'health' && !section.childElementCount)
    showHealth(section, data, (id) => {
      reset()
      openDiff(actions, id)
    })
  if (page === 'projects' && !section.childElementCount)
    projects(section, data, (project) => {
      reset()
      filter('Project', project)
      location.hash = '#overview'
    })
  if (!changes && views.drawLog) {
    views.drawLog.dispose()
    views.drawLog = undefined
  }

  update()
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
  if (!requiredElement('#trends').hidden) {
    views.trends ??= timeExplorer(
      requiredElement('#trends'),
      views.actions.drill,
    )
    views.trends.update(rows)
  } else views.trends?.pause()
}
/**
 * Synchronize the current route with the selected data.
 * @param views - Mounted report views.
 * @param routes - Active navigation.
 * @param rows - Selected revisions.
 */
function present(views: Views, routes: Routes, rows: Commit[]) {
  const { data, map, drawOverview, drawStory, actions } = views
  const empty = requiredElement('#selection-empty')
  empty.hidden =
    rows.length > 0 ||
    !requiredElement('#health').hidden ||
    !requiredElement('#projects').hidden

  presentRole(views, routes, rows)
  if (!requiredElement('#overview').hidden) {
    map(requiredElement('#exploreHome'), rows)
    drawOverview(rows)
    drawStory(rows)
  }

  presentTrends(views, rows)
  requiredElement('#navCount').textContent = number(rows.length)
  const count = text('resultCount', {
    selected: rows.length,
    total: data.commits.length,
  })
  requiredElement('#results').textContent = count
  routes.reportScope.textContent = text('filtersCount', { count })
  if (!requiredElement('#changes').hidden) {
    views.drawLog ??= changeLog(
      requiredElement('#log'),
      button('#more'),
      data.evidence ?? [],
      signed,
    )
    views.drawLog(rows, actions.focused())
  }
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
