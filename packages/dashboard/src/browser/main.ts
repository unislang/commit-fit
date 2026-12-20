/** @file Validate embedded data and coordinate shared repository dashboard interactions. */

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

/**
 * Bind report filters, navigation, charts and change details to one selection.
 * @param data - Validated repository report.
 * @throws If a required report control is absent or malformed.
 */
function render(data: Report) {
  const drawOverview = overview(
    data,
    (key, value) => {
      filter(key, value)
    },
    (id) => {
      openDiff(id)
    },
    (id) => {
      find(id)
    },
    () => {
      browseFiles()
    },
  )
  showActivity(requiredElement('#recency'), data)
  let drawLog: ReturnType<typeof changeLog> | undefined
  requiredElement('#repo').textContent =
    data.repo + ' / ' + data.head.slice(0, 9)
  requiredElement('#provider').textContent =
    data.provider + ' · ' + data.generated.slice(0, 10)

  const {
    fileScope,
    drill,
    filter,
    find,
    update,
    reset,
    clearFocus,
    focused,
    showRoleFilters,
    browseFiles,
    syncReviewScope,
  } = selection(data, present, () => {
    drawReport.cancel()
  })
  /**
   * Reveal a specific revision in the change log.
   * @param id - Commit ID.
   */
  const openDiff = (id: string) => {
    drill('Commit ' + id.slice(0, 9), [id])
  }
  const empty = requiredElement('#selection-empty')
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
  const map = explorer(data, drill)
  let trends: ReturnType<typeof timeExplorer> | undefined
  const drawReport = brief(requiredElement('#reports'), data, (entry) => {
    drill(entry.label, entry.ids)
  })

  const { roles, persona, reportScope, route } = routing(data, (page) => {
    showRoleFilters(page === 'reports' || page === 'trends')
    syncReviewScope()
    const changes = page === 'changes'
    if (!changes) clearFocus()
    const section = requiredElement('#' + page)
    if (page === 'health' && !section.childElementCount)
      showHealth(section, data, (id) => {
        reset()
        openDiff(id)
      })
    if (page === 'projects' && !section.childElementCount)
      projects(section, data, (project) => {
        reset()
        filter('Project', project)
        location.hash = '#overview'
      })
    if (!changes && drawLog) {
      drawLog.dispose()
      drawLog = undefined
    }

    update()
  })
  /**
   * Format numeric labels using the active locale.
   * @param n - Numeric value.
   * @returns Localized display text.
   */
  const fmt = (n: number) => n.toLocaleString()
  /**
   * Initialize playback on demand and pause it when leaving the time view.
   * @param rows - Current history selection.
   */
  function presentTrends(rows: Commit[]) {
    if (!requiredElement('#trends').hidden) {
      trends ??= timeExplorer(requiredElement('#trends'), drill)
      trends.update(rows)
    } else trends?.pause()
  }
  /**
   * Publish the completed selection only to views on the active route.
   * @param rows - All matches in repository order.
   */
  function present(rows: Commit[]) {
    empty.hidden =
      rows.length > 0 ||
      !requiredElement('#health').hidden ||
      !requiredElement('#projects').hidden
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
    if (!requiredElement('#overview').hidden) {
      map(requiredElement('#exploreHome'), rows)
      drawOverview(rows)
    }
    presentTrends(rows)
    requiredElement('#navCount').textContent = fmt(rows.length)
    const count =
      fmt(rows.length) + ' of ' + fmt(data.commits.length) + ' commits'
    requiredElement('#results').textContent = count
    reportScope.textContent = 'Filters · ' + count
    if (!requiredElement('#changes').hidden) {
      drawLog ??= changeLog(
        requiredElement('#log'),
        button('#more'),
        data.evidence ?? [],
        signed,
      )
      drawLog(rows, focused())
    }
  }
  route()
}
