/** @file Coordinate activity selections, real month windows and responsive map updates. */
import type { Report, Commit } from '@commit-fit/domain'
import { text } from './locale.js'
import {
  Group,
  Measure,
  activityMap,
  associations,
  type Selection,
} from './activity-map.js'
import { drawGrid, monthlyBuckets, syncSelection } from './activity-grid.js'
import { activityView, inspection } from './activity-view.js'
import { paint } from './canvas.js'

type Preset = { title: string; group: string; metric: string }
type Focus = {
  selection: Selection
  group: string
  metric: string
  page: number
  end: number
  search: string
}
type Open = (name: string, ids: string[]) => void
const standard = {
  title: 'All roles',
  group: Group.Folder,
  metric: Measure.Commits,
}
const size = 6

/**
 * Describe the visible group range or provide a recovery action.
 * @param start - Zero-based first visible group.
 * @param count - Groups shown on the page.
 * @param total - Groups matching the current filter.
 * @returns Human-readable pager status.
 */
function groupRange(start: number, count: number, total: number) {
  if (!count) return text('noGroups')
  return text('groupRange', { first: start + 1, last: start + count, total })
}

/**
 * Read the localized caption independently of the stable option value.
 * @param select - Active map control.
 * @returns Visible group or measurement.
 */
function caption(select: HTMLSelectElement) {
  return select.selectedOptions.item(0)?.text ?? select.value
}
/**
 * Label a two-state action and disable its inactive state while nothing is selected.
 * @param button - Pin or breakdown control.
 * @param on - Whether the state is active and can be left.
 * @param labels - Captions for leaving and entering the state.
 * @param empty - Whether the current selection has no commits.
 */
function toggleAction(
  button: HTMLButtonElement,
  on: boolean,
  labels: { on: string; off: string },
  empty: boolean,
) {
  button.textContent = on ? labels.on : labels.off
  button.disabled = !on && empty
}
/**
 * Compare two commit lists by identity and order.
 * @param current - Commits already shown.
 * @param next - Commits about to be shown.
 * @returns Whether both lists hold the same commits in the same order.
 */
function sameRows(current: readonly Commit[], next: readonly Commit[]) {
  return (
    current.length === next.length && next.every((c, i) => current[i] === c)
  )
}
/** Keep one report's selection and baseline independent of other explorers. */
class ActivityExplorer {
  private readonly ui = activityView()
  private readonly labels: ReturnType<typeof associations>
  private rows: Commit[] = []
  private preset: Preset = standard
  private model: ReturnType<typeof activityMap>
  private page = 0
  private end = 0
  private active: Selection = { label: text('allMatching'), rows: [] }
  private baseline: Selection | undefined
  private focus: Focus | undefined
  private cells: HTMLElement[] = []
  private width = this.columns()

  /**
   * Bind stable controls and observe only this explorer's canvas.
   * @param report - Full history used to resolve associations.
   * @param open - Commit list navigator.
   */
  constructor(report: Report, open: Open) {
    this.labels = associations(report)
    this.model = activityMap([], standard.group, standard.metric, this.labels)
    this.bindSettings(open)
    this.bindPaging()
    new ResizeObserver(() => {
      this.resize()
    }).observe(this.ui.stage)
  }

  /** Select the month window for the current container.
   * @returns Number of visible month columns.
   */
  private columns() {
    const width = this.ui.surface.clientWidth
    return width < 500 ? 3 : width < 720 ? 6 : 12
  }

  /** Redraw the time window when changing breakpoints, otherwise repaint only the canvas. */
  private resize() {
    const count = this.columns()
    if (this.width === count) {
      paint(this.ui.canvas, this.cells)
      return
    }
    this.width = count
    this.end = Math.min(this.model.months.length, Math.max(count, this.end))
    this.draw()
  }

  /** Render the selected totals and enable only meaningful actions. */
  private updateInspector() {
    const { info, pin, zoom, go } = this.ui
    const empty = !this.active.rows.length
    const pinning = { on: text('clearPin'), off: text('pin') }
    const zooming = { on: text('back'), off: text('breakdown') }
    inspection(info, this.active, this.baseline, this.focus?.selection.label)
    toggleAction(pin, Boolean(this.baseline), pinning, empty)
    toggleAction(zoom, Boolean(this.focus), zooming, empty)
    go.disabled = empty
  }

  /**
   * Update navigation and the empty state for the visible page.
   * @param count - Groups shown.
   * @param total - Matching groups.
   */
  private updatePage(count: number, total: number) {
    const ui = this.ui
    ui.prev.disabled = this.page === 0
    ui.next.disabled = this.page + size >= total
    ui.earlier.disabled = this.end <= this.width
    ui.later.disabled = this.end === this.model.months.length
    ui.monthBar.hidden = this.width >= this.model.months.length
    ui.navigation.hidden = total <= size
    ui.status.textContent = groupRange(this.page, count, total)
    ui.aside.hidden = !count && !this.focus
    ui.stage.hidden = ui.table.hidden = ui.help.hidden = !count
    ui.footer.classList.toggle('empty-state', !count)
    ui.legend.hidden = !count || ui.coloring.selectedIndex !== 0
  }

  /**
   * Explain the selected comparison scale with its actual denominator.
   * @param maximum - Highest measurement on the current page.
   */
  private describeScale(maximum: number) {
    const { settings, metric, group, explain, legend } = this.ui
    const label = caption(metric)
    settings.textContent = text('by', {
      metric: label,
      group: caption(group).toLowerCase(),
    })
    settings.setAttribute(
      'aria-label',
      text('mapSettings', { label: settings.textContent }),
    )
    explain.textContent = legend.hidden
      ? text('volumeHelp', { metric: label.toLowerCase(), maximum })
      : text('normalHelp')
  }

  /**
   * Keep a selected cell only while its group and month remain visible.
   * @param groups - Current page of ranked groups.
   * @param months - Visible month keys.
   */
  private retainSelection(groups: Selection[], months: string[]) {
    if (
      groups.some(
        (item) =>
          item.label === this.active.label ||
          months.some(
            (month) => this.active.label === `${item.label} · ${month}`,
          ),
      )
    )
      return
    this.active = groups[0] ?? { label: text('noSelection'), rows: [] }
    this.updateInspector()
  }

  /** Rebuild only the visible rows and synchronize the accessible grid with its canvas. */
  private draw() {
    const { search } = this.ui
    const term = search.value.trim().toLowerCase()
    const matches = this.model.ranked.filter((item) =>
      item.label.toLowerCase().includes(term),
    )
    const groups = matches.slice(this.page, this.page + size)
    const months = this.model.months.slice(
      Math.max(0, this.end - this.width),
      this.end,
    )
    this.retainSelection(groups, months)
    this.updatePage(groups.length, matches.length)
    this.renderGrid(groups, months)
  }

  /**
   * Paint the visible month cells and update keyboard selection.
   * @param groups - Visible groups on the current page.
   * @param months - Columns in the current time window.
   */
  private renderGrid(groups: Selection[], months: string[]) {
    const { table, metric, group, legend, canvas } = this.ui
    const buckets = groups.map((item) =>
      monthlyBuckets(item, months, metric.value),
    )
    const { value } = this.model
    const maximum = Math.max(
      1,
      ...buckets.flatMap((row) => row.series.map(value)),
    )
    this.describeScale(maximum)
    this.cells = drawGrid(table, buckets, {
      metric: caption(metric),
      group: caption(group),
      relative: !legend.hidden,
      months,
      maximum,
      value,
      /**
       * Synchronize a grid selection with the inspector.
       * @param selected - Cell or group chosen by the reader.
       */
      select: (selected) => {
        this.active = selected
        syncSelection(table, selected.label)
        this.updateInspector()
      },
    })
    syncSelection(table, this.active.label)
    paint(canvas, this.cells)
  }

  /** Recompute the ranked view after a grouping, role or scope change. */
  private refresh() {
    const { search, group, metric } = this.ui
    this.page = 0
    search.value = ''
    this.model = activityMap(
      this.focus ? this.focus.selection.rows : this.rows,
      group.value,
      metric.value,
      this.labels,
    )
    this.end = this.model.months.length
    this.active = this.model.ranked[0] ?? {
      label: text('noSelection'),
      rows: [],
    }
    this.updateInspector()
    this.draw()
  }

  /** Clear pins and restore this role's default map settings. */
  private reset() {
    this.baseline = this.focus = undefined
    this.ui.coloring.selectedIndex = 0
    this.ui.group.value = this.preset.group
    this.ui.metric.value = this.preset.metric
    this.refresh()
  }

  /** Toggle a breakdown while preserving the parent search, page and time window. */
  private toggleFocus() {
    const { group, metric, search } = this.ui
    if (this.focus) {
      const prior = this.focus
      this.focus = undefined
      group.value = prior.group
      metric.value = prior.metric
      this.model = activityMap(
        this.rows,
        group.value,
        metric.value,
        this.labels,
      )
      this.active = prior.selection
      this.page = prior.page
      this.end = Math.min(
        this.model.months.length,
        Math.max(this.width, prior.end),
      )
      search.value = prior.search
      this.updateInspector()
      this.draw()
      return
    }
    this.focus = {
      selection: this.active,
      group: group.value,
      metric: metric.value,
      page: this.page,
      end: this.end,
      search: search.value,
    }
    group.value = Object.is(group.value, Group.File) ? Group.Author : Group.File
    this.refresh()
  }

  /**
   * Connect grouping, search, comparison and navigation actions.
   * @param open - Commit list navigator.
   */
  private bindSettings(open: Open) {
    const { settings, controls, group, metric, search, coloring, clear } =
      this.ui
    settings.onclick = () => {
      settings.setAttribute(
        'aria-expanded',
        String(controls.classList.toggle('expanded')),
      )
    }
    coloring.onchange = () => {
      this.draw()
    }
    clear.onclick = () => {
      this.reset()
    }
    group.onchange = metric.onchange = () => {
      this.refresh()
    }
    search.oninput = () => {
      this.page = 0
      this.draw()
    }
    this.bindInspector(open)
  }
  /**
   * Connect the pinned baseline, breakdown and change log actions.
   * @param open - Navigator for the selected history.
   */
  private bindInspector(open: Open) {
    const { go, pin, zoom } = this.ui
    go.onclick = () => {
      open(
        this.active.label,
        this.active.rows.map((c) => c.id),
      )
    }
    pin.onclick = () => {
      this.baseline = this.baseline ? undefined : this.active
      this.updateInspector()
    }
    zoom.onclick = () => {
      this.toggleFocus()
    }
  }

  /** Keep focus on an enabled control at the ends of either axis. */
  private bindPaging() {
    const { prev, next, earlier, later } = this.ui
    prev.onclick = () => {
      this.page -= size
      this.draw()
      if (prev.disabled) next.focus()
    }
    next.onclick = () => {
      this.page += size
      this.draw()
      if (next.disabled) prev.focus()
    }
    earlier.onclick = () => {
      this.end = Math.max(this.width, this.end - this.width)
      this.draw()
      if (earlier.disabled) later.focus()
    }
    later.onclick = () => {
      this.end = Math.min(this.model.months.length, this.end + this.width)
      this.draw()
      if (later.disabled) earlier.focus()
    }
  }

  /**
   * Attach the explorer and reset its state when the role or history changes.
   * @param root - Destination element.
   * @param items - Visible commits.
   * @param role - Active role preset.
   */
  mount(root: HTMLElement, items: Commit[], role: Preset = standard) {
    root.append(this.ui.panel)
    const stale = this.stale(items, role)
    this.rows = items
    this.preset = role
    if (stale) this.reset()
    else this.draw()
  }

  /**
   * Decide whether the mounted state no longer matches the requested view.
   * @param items - Visible commits.
   * @param role - Active role preset.
   * @returns Whether the role or history changed, or nothing was drawn yet.
   */
  private stale(items: Commit[], role: Preset) {
    return (
      this.preset.title !== role.title ||
      !sameRows(this.rows, items) ||
      !this.ui.table.tHead
    )
  }
}

/**
 * Create a responsive explorer bound to one report.
 * @param report - Complete report.
 * @param open - Handler opening selected commits.
 * @returns A function mounting or updating the explorer for a filtered view.
 */
export function explorer(report: Report, open: Open) {
  const view = new ActivityExplorer(report, open)
  return view.mount.bind(view)
}
