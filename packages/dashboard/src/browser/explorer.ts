/** @file Connect the monthly activity map to selections, comparisons and revision drill-down. */

import type { Report, Commit } from '@commit-fit/domain'
import {
  activityMap,
  associations,
  groups,
  measures,
  totals,
  type Selection,
} from './activity-map.js'
import { monthlyContext, scale, type MonthContext } from './activity-context.js'
import { paint, palette, shade } from './canvas.js'
import { el } from './element.js'
import { compact } from './hotspots.js'

/**
 * Format activity totals for display.
 * @param n - Count or volume.
 * @returns Localized number.
 */
const format = (n: number) => n.toLocaleString()
const size = 6
type Preset = { title: string; group: string; metric: string }
const standard = { title: 'All roles', group: 'Folder', metric: 'Commits' }
/**
 * Append a labeled selector for explorer settings.
 * @param container - Control bar.
 * @param name - Accessible name.
 * @param values - Allowed labels.
 * @returns New select element.
 */
function choice(container: HTMLElement, name: string, values: string[]) {
  const input = el(el(container, 'label', name), 'select')
  for (const value of values) input.add(new Option(value))
  return input
}
/**
 * Compare the current selection against a pinned baseline.
 * @param root - Inspector region.
 * @param selection - Focused group or time interval.
 * @param baseline - Optional pinned selection.
 */
function inspection(
  root: HTMLElement,
  selection: Selection,
  baseline: Selection | undefined,
) {
  root.replaceChildren()
  el(root, 'small', 'Selection')
  const title = el(root, 'h3', selection.label)
  if (selection.label.length > 90) {
    title.textContent = compact(selection.label)
    const full = el(root, 'details', undefined, 'map-full')
    el(full, 'summary', 'Show full name')
    el(full, 'code', selection.label)
  }
  if (selection.context) el(root, 'p', selection.context, 'map-context')
  if (baseline) el(root, 'p', 'Change from ' + baseline.label)
  const values = totals(selection.rows)
  const prior = totals(baseline?.rows ?? [])
  const list = el(root, 'dl')
  for (const [i, label] of [
    'Commits',
    'Flagged',
    'Lines changed',
    'Contributors',
  ].entries()) {
    const item = el(list, 'div')
    el(item, 'dt', label)
    const count = Number(values[i])
    const cell = el(item, 'dd', format(count))
    if (baseline) {
      const diff = count - Number(prior[i])
      el(cell, 'span', (diff > 0 ? '+' : '') + format(diff))
    }
  }
}
/**
 * Create a responsive explorer bound to one report.
 * @param report - Complete report.
 * @param open - Handler opening the selected commits.
 * @returns A function mounting or updating the explorer for a filtered view.
 */
export function explorer(
  report: Report,
  open: (name: string, ids: string[]) => void,
) {
  const panel = document.createElement('article')
  panel.className = 'explorer'
  const heading = el(panel, 'div', undefined, 'row')
  el(heading, 'h2', 'Activity map')
  const settings = el(heading, 'button', 'Map settings', 'map-settings')
  settings.setAttribute('aria-expanded', 'false')
  settings.setAttribute('aria-controls', 'map-controls')
  const controls = el(heading, 'div', undefined, 'map-controls')
  controls.id = 'map-controls'
  settings.onclick = () => {
    settings.setAttribute(
      'aria-expanded',
      String(controls.classList.toggle('expanded')),
    )
  }
  const group = choice(controls, 'Group by', groups)
  const metric = choice(controls, 'Measure', measures)
  const coloring = choice(controls, 'Color by', ['Normal range', 'Volume'])
  const clear = el(controls, 'button', 'Reset map')
  const intro = el(
    panel,
    'small',
    'Choose a row or month. Use arrow keys to move and Enter to select.',
    'map-intro',
  )
  intro.id = 'map-intro'
  const frame = el(panel, 'div', undefined, 'map-frame')
  const surface = el(frame, 'div', undefined, 'map-surface')
  const tools = el(surface, 'div', undefined, 'row map-tools')
  const search = el(tools, 'input')
  search.type = 'search'
  search.setAttribute('aria-label', 'Find a group')
  search.placeholder = 'Find a group'
  const monthBar = el(tools, 'div', undefined, 'inline')
  const earlier = el(monthBar, 'button', 'Earlier')
  const later = el(monthBar, 'button', 'Later')
  const legend = el(surface, 'div', undefined, 'map-legend')
  for (const color of Object.values(scale)) {
    const key = el(legend, 'span')
    const chip = el(key, 'i', color.mark)
    chip.style.background = color.fill
    chip.setAttribute('aria-hidden', 'true')
    if (color === scale.spike) chip.style.color = 'white'
    key.append(color.label)
  }
  const stage = el(surface, 'div', undefined, 'map-stage')
  const canvas = el(stage, 'canvas')
  canvas.setAttribute('aria-hidden', 'true')
  const table = el(stage, 'table')
  table.setAttribute('role', 'grid')
  table.setAttribute('aria-describedby', intro.id)
  const footer = el(surface, 'div', undefined, 'row map-footer')
  const status = el(footer, 'small')
  status.setAttribute('role', 'status')
  const navigation = el(footer, 'div', undefined, 'inline')
  const prev = el(navigation, 'button', 'Previous groups')
  const next = el(navigation, 'button', 'Next groups')
  const aside = el(frame, 'div', undefined, 'inspector')
  const info = el(aside, 'div')
  info.setAttribute('role', 'status')
  const actions = el(aside, 'div', undefined, 'map-actions')
  const pin = el(actions, 'button', 'Pin to compare')
  const zoom = el(actions, 'button', 'Break down')
  const go = el(actions, 'button', 'Open commits')
  const help = el(panel, 'details', undefined, 'reading-guide')
  el(help, 'summary', 'How to read the map')
  const explain = el(help, 'small', undefined, 'map-note')
  help.append(intro)
  const labels = associations(report)
  let rows: Commit[] = []
  let preset = standard
  let model = activityMap([], standard.group, standard.metric, labels)
  let page = 0,
    end = 0
  let active: Selection = { label: 'All matching changes', rows: [] }
  let baseline: Selection | undefined
  let focus:
    | {
        selection: Selection
        group: string
        metric: string
        page: number
        end: number
        search: string
      }
    | undefined
  let cells: HTMLElement[] = []
  /**
   * Select a readable month count for the available width.
   * @returns Number of visible month columns.
   */
  const columns = () =>
    surface.clientWidth < 500 ? 3 : surface.clientWidth < 720 ? 6 : 12
  let width = columns()
  /**
   * Refresh comparison details for the current focus and baseline.
   */
  function updateInspector() {
    inspection(info, active, baseline)
    if (focus)
      info.querySelector('small')?.append(' within ' + focus.selection.label)
    pin.textContent = baseline ? 'Clear comparison' : 'Pin to compare'
    pin.disabled = !baseline && !active.rows.length
    zoom.textContent = focus ? 'Back to all groups' : 'Break down'
    zoom.disabled = !focus && !active.rows.length
    go.disabled = !active.rows.length
  }
  /**
   * Apply the selected scale to one accessible button and its canvas backing.
   * @param cell - Interactive month button.
   * @param context - The row-specific comparison for this month.
   * @param level - Quantized volume when comparing the visible page.
   */
  function colorCell(
    cell: HTMLButtonElement,
    context: MonthContext | undefined,
    level: number,
  ) {
    if (!legend.hidden && context) {
      const color = scale[context.band]
      cell.style.setProperty('--fill', color.fill)
      cell.dataset.mark = color.mark
      cell.className = context.band === 'spike' ? 'deep' : 'light'
    } else {
      cell.style.setProperty('--fill', String(palette[level]))
      cell.className = level >= 3 ? 'deep' : 'light'
    }
    if (context) {
      cell.title = cell.title + ' · ' + context.explanation
      cell.setAttribute(
        'aria-label',
        String(cell.getAttribute('aria-label')) + ' · ' + context.explanation,
      )
    }
  }
  /**
   * Rebuild visible month cells and their keyboard selection controls.
   */
  function draw() {
    const term = search.value.trim().toLowerCase()
    const matches = model.ranked.filter((item) =>
      item.label.toLowerCase().includes(term),
    )
    const groups = matches.slice(page, page + size)
    const months = model.months.slice(Math.max(0, end - width), end)
    if (
      !groups.some(
        (item) =>
          item.label === active.label ||
          months.some((m) => active.label === item.label + ' · ' + m),
      )
    ) {
      active = groups[0] ?? { label: 'No selection', rows: [] }
      updateInspector()
    }
    prev.disabled = page === 0
    next.disabled = page + size >= matches.length
    earlier.disabled = end <= width
    later.disabled = end === model.months.length
    monthBar.hidden = width >= model.months.length
    navigation.hidden = matches.length <= size
    status.textContent = groups.length
      ? format(page + 1) +
        '–' +
        format(page + groups.length) +
        ' of ' +
        format(matches.length) +
        ' groups'
      : 'No matching groups. Try a different group or measure.'
    table.replaceChildren()
    stage.hidden = aside.hidden = table.hidden = !groups.length
    footer.classList.toggle('empty-state', !groups.length)
    table.setAttribute(
      'aria-label',
      metric.value + ' by ' + group.value + ' and author month',
    )
    const header = table.createTHead().insertRow()
    el(header, 'th', group.value).scope = 'col'
    for (const month of months) {
      const label = el(header, 'th', month.slice(5) + '/' + month.slice(2, 4))
      label.scope = 'col'
      label.title = month
    }
    const body = table.createTBody()
    cells = []
    const buckets = groups.map((item) => {
      const byMonth = new Map(months.map((month) => [month, Array<Commit>()]))
      const totals = new Map<string, number>()
      for (const commit of item.rows) {
        const month = commit.date.slice(0, 7)
        byMonth.get(month)?.push(commit)
        totals.set(
          month,
          (totals.get(month) ?? 0) +
            (metric.value === 'Lines changed'
              ? commit.added + commit.deleted
              : 1),
        )
      }
      return {
        item,
        series: [...byMonth.values()],
        contexts: monthlyContext(totals),
      }
    })
    const maximum = Math.max(
      1,
      ...buckets.flatMap((row) => row.series.map(model.value)),
    )
    help.hidden = !groups.length
    legend.hidden = !groups.length || coloring.selectedIndex !== 0
    settings.textContent = metric.value + ' by ' + group.value.toLowerCase()
    settings.setAttribute(
      'aria-label',
      'Map settings · ' + settings.textContent,
    )
    explain.textContent = !legend.hidden
      ? 'Normal range is 50–150% of each row’s median over 3–6 prior active months. Dashes mean no matches. Partial months can look low. Activity alone does not establish quality.'
      : 'Darker cells mean more ' +
        metric.value.toLowerCase() +
        ' on this page. Peak ' +
        format(maximum) +
        '. Months use the author date (MM/YY). File, folder, language and project totals count only matching lines. Flags apply to commits.'
    /**
     * Attach a selection action to the grid.
     * @param parent - Cell container.
     * @param text - Visible label.
     * @param selection - Selection represented by this cell.
     * @returns Interactive cell button.
     */
    const select = (
      parent: HTMLElement,
      text: string,
      selection: Selection,
    ) => {
      const button = el(parent, 'button', text)
      button.setAttribute(
        'aria-label',
        selection.label +
          ' · ' +
          format(model.value(selection.rows)) +
          ' ' +
          metric.value,
      )
      button.title = selection.label
      button.tabIndex = -1
      button.setAttribute(
        'aria-pressed',
        String(selection.label === active.label),
      )
      button.onclick = () => {
        active = selection
        for (const other of table.querySelectorAll('button'))
          other.setAttribute('aria-pressed', String(other === button))
        updateInspector()
      }
      return button
    }
    for (const { item, series, contexts } of buckets) {
      const row = body.insertRow()
      const th = el(row, 'th')
      th.scope = 'row'
      select(th, compact(item.label), item)
      for (const [i, items] of series.entries()) {
        const td = row.insertCell()
        if (!items.length) {
          td.textContent = '–'
          continue
        }
        const count = model.value(items)
        const context = contexts.get(String(months[i]))
        const level = shade(count, maximum)
        const cell = select(td, format(count), {
          label: item.label + ' · ' + String(months[i]),
          rows: items,
          context: context?.explanation,
        })
        colorCell(cell, context, level)
        cells.push(cell)
      }
    }
    const buttons = [...table.querySelectorAll('button')]
    const start =
      buttons.find((b) => b.getAttribute('aria-pressed') === 'true') ??
      buttons[0]
    if (start) start.tabIndex = 0
    for (const button of buttons) {
      button.onfocus = () => {
        for (const item of buttons) item.tabIndex = item === button ? 0 : -1
      }
      button.onkeydown = (event) => {
        const row = button.closest('tr')
        if (!row) return
        const horizontal = [...row.querySelectorAll('button')]
        const index = horizontal.indexOf(button)
        let target: HTMLButtonElement | undefined | null
        switch (event.key) {
          case 'ArrowRight':
            target = horizontal[index + 1]
            break
          case 'ArrowLeft':
            target = horizontal[index - 1]
            break
          case 'Home':
            target = horizontal[0]
            break
          case 'End':
            target = horizontal.at(-1)
            break
          case 'ArrowDown':
          case 'ArrowUp': {
            const adjacent =
              event.key === 'ArrowDown'
                ? row.nextElementSibling
                : row.previousElementSibling
            const column = [...row.children].findIndex((cell) =>
              cell.contains(button),
            )
            target =
              adjacent?.children[column]?.querySelector('button') ??
              adjacent?.querySelector('button')
            break
          }
          default:
            return
        }
        event.preventDefault()
        target?.focus()
      }
    }
    paint(canvas, cells)
  }
  /**
   * Recompute ranked activity after settings change.
   */
  function refresh() {
    page = 0
    search.value = ''
    model = activityMap(
      focus?.selection.rows ?? rows,
      group.value,
      metric.value,
      labels,
    )
    end = model.months.length
    active = model.ranked[0] ?? { label: 'No selection', rows: [] }
    updateInspector()
    draw()
  }
  /**
   * Clear the current comparison and restore the role’s explorer settings.
   */
  function reset() {
    baseline = focus = undefined
    coloring.selectedIndex = 0
    group.value = preset.group
    metric.value = preset.metric
    refresh()
  }
  coloring.onchange = draw
  clear.onclick = reset
  group.onchange = metric.onchange = refresh
  search.oninput = () => {
    page = 0
    draw()
  }
  prev.onclick = () => {
    page -= size
    draw()
    if (prev.disabled) next.focus()
  }
  next.onclick = () => {
    page += size
    draw()
    if (next.disabled) prev.focus()
  }
  earlier.onclick = () => {
    end = Math.max(width, end - width)
    draw()
    if (earlier.disabled) later.focus()
  }
  later.onclick = () => {
    end = Math.min(model.months.length, end + width)
    draw()
    if (later.disabled) earlier.focus()
  }
  go.onclick = () => {
    open(
      active.label,
      active.rows.map((c) => c.id),
    )
  }
  pin.onclick = () => {
    baseline = baseline ? undefined : active
    updateInspector()
  }
  zoom.onclick = () => {
    if (focus) {
      const previous = focus
      focus = undefined
      group.value = previous.group
      metric.value = previous.metric
      model = activityMap(rows, group.value, metric.value, labels)
      active = previous.selection
      page = previous.page
      end = Math.min(model.months.length, Math.max(width, previous.end))
      search.value = previous.search
      updateInspector()
      draw()
      return
    }
    focus = {
      selection: active,
      group: group.value,
      metric: metric.value,
      page,
      end,
      search: search.value,
    }
    group.value = group.value === 'File' ? 'Author' : 'File'
    refresh()
  }
  new ResizeObserver(() => {
    const count = columns()
    if (width !== count) {
      width = count
      end = Math.min(model.months.length, Math.max(width, end))
      draw()
    } else paint(canvas, cells)
  }).observe(stage)
  /**
   * Attach the explorer and reset its state when the role or history changes.
   * @param root - Destination element.
   * @param items - Currently visible commits.
   * @param role - Active role preset.
   */
  const mountExplorer = (
    root: HTMLElement,
    items: Commit[],
    role: Preset = standard,
  ) => {
    root.append(panel)
    const changed =
      preset.title !== role.title ||
      items.length !== rows.length ||
      items.some((c, i) => rows[i] !== c)
    rows = items
    preset = role
    if (changed || !table.tHead) reset()
    else draw()
  }
  return mountExplorer
}
