/** @file Render bounded month cells and delegate grid navigation to native buttons. */
import { html, render, nothing } from 'lit-html'
import { styleMap } from 'lit-html/directives/style-map.js'
import type { Commit } from '@commit-fit/domain'
import { text, number } from './locale.js'
import { Measure, type Selection } from './activity-map.js'
import { monthlyContext, scale, type MonthContext } from './activity-context.js'
import { palette, shade } from './canvas.js'
import { compact } from './hotspots.js'

type Layout = {
  group: string
  metric: string
  months: string[]
  maximum: number
  relative: boolean
  value: (rows: Commit[]) => number
  select: (selection: Selection) => void
}

/**
 * Measure one commit in the selected quantity.
 * @param commit - Revision to measure.
 * @param metric - Selected quantity.
 * @returns Changed lines for the line measure, otherwise one.
 */
function amount(commit: Commit, metric: string) {
  return Object.is(metric, Measure.Lines) ? commit.added + commit.deleted : 1
}

/**
 * Add an amount to the running total of a month.
 * @param totals - Totals by month.
 * @param month - Month key receiving the amount.
 * @param value - Amount to add.
 */
function accumulate(totals: Map<string, number>, month: string, value: number) {
  totals.set(month, (totals.get(month) ?? 0) + value)
}

/**
 * Bucket visible commits and retain the full history for each monthly median.
 * @param item - Ranked group in this page.
 * @param months - Visible months in chronological order.
 * @param metric - Selected quantity.
 * @returns Visible revisions and baseline comparisons per month.
 */
export function monthlyBuckets(
  item: Selection,
  months: string[],
  metric: string,
) {
  const buckets = new Map(months.map((month) => [month, Array<Commit>()]))
  const totals = new Map<string, number>()
  for (const commit of item.rows) {
    const month = commit.date.slice(0, 7)
    buckets.get(month)?.push(commit)
    accumulate(totals, month, amount(commit, metric))
  }
  return {
    item,
    series: [...buckets.values()],
    contexts: monthlyContext(totals),
  }
}

/**
 * Compute contrast and the visible mark for a measured cell.
 * @param context - Baseline evidence if available.
 * @param level - Quantized absolute volume.
 * @param relative - Whether the median comparison is active.
 * @returns Color, text contrast and an optional non-color cue.
 */
function appearance(
  context: MonthContext | undefined,
  level: number,
  relative: boolean,
) {
  if (relative && context)
    return { ...scale[context.band], deep: context.band === 'spike' }
  return { fill: String(palette[level]), deep: level >= 3, mark: nothing }
}

/**
 * Read the baseline explanation and its suffix for labels.
 * @param context - Baseline evidence if available.
 * @returns The explanation and a separated suffix, both empty without a baseline.
 */
function hint(context: MonthContext | undefined) {
  if (!context) return { explanation: undefined, details: '' }
  const { explanation } = context
  return { explanation, details: ` · ${explanation}` }
}

/**
 * Describe one month as an accessible action, or a dash when no records match.
 * @param row - Group and comparison data.
 * @param index - Visible column index.
 * @param items - Revisions for the cell, empty for an idle month.
 * @param layout - Active settings and selection callback.
 * @returns The cell content for a single group and month.
 */
function monthButton(
  row: ReturnType<typeof monthlyBuckets>,
  index: number,
  items: Commit[],
  layout: Layout,
) {
  if (!items.length) return '–'
  const month = String(layout.months[index])
  const context = row.contexts.get(month)
  const label = `${row.item.label} · ${month}`
  const { explanation, details } = hint(context)
  const count = layout.value(items)
  const { fill, deep, mark } = appearance(
    context,
    shade(count, layout.maximum),
    layout.relative,
  )
  const selection = { label, rows: items, context: explanation }
  return html`<button
    class=${deep ? 'deep' : 'light'}
    data-mark=${mark}
    data-label=${label}
    title=${[label, details].join('')}
    tabindex="-1"
    style=${styleMap({ '--fill': fill })}
    aria-label=${`${label} · ${number(count)} ${layout.metric}${details}`}
    @click=${() => {
      layout.select(selection)
    }}
  >
    ${number(count)}
  </button>`
}

/**
 * Render an accessible group label and its visible months.
 * @param row - One visible group.
 * @param layout - Current view settings.
 * @returns A row with a native header and month actions.
 */
function gridRow(row: ReturnType<typeof monthlyBuckets>, layout: Layout) {
  const { item, series } = row
  const quantity = number(layout.value(item.rows))
  return html`<tr>
    <th scope="row">
      <button
        data-label=${item.label}
        title=${item.label}
        tabindex="-1"
        aria-label=${`${item.label} · ${quantity} ${layout.metric}`}
        @click=${() => {
          layout.select(item)
        }}
      >
        ${compact(item.label)}
      </button>
    </th>
    ${series.map((items, index) => html`<td>${monthButton(row, index, items, layout)}</td>`)}
  </tr>`
}

/**
 * Resolve arrow, Home and End movement without leaving the current grid.
 * @param button - Focused map action.
 * @param event - Keyboard input for the grid.
 */
function navigate(button: HTMLButtonElement, event: KeyboardEvent) {
  const row = button.closest('tr')
  if (!row) return
  const targets = movements(row, button, event.key === 'ArrowDown')
  if (!Object.hasOwn(targets, event.key)) return
  event.preventDefault()
  focusOn(targets[event.key])
}

type Target = HTMLButtonElement | undefined | null

/**
 * Move focus to a button when the movement has a destination.
 * @param target - Destination button, absent at a grid edge.
 */
function focusOn(target: Target) {
  if (target) target.focus()
}

/**
 * Find the first button within a cell or row when it exists.
 * @param scope - Cell or row to search, absent beyond the grid.
 * @returns Its first button, or nothing.
 */
function firstButton(scope: Element | null | undefined): Target {
  return scope ? scope.querySelector('button') : null
}

/**
 * Find the button above or below, preferring the same column.
 * @param row - Row holding the focused button.
 * @param button - Focused map action.
 * @param down - Whether to look at the following row.
 * @returns The adjacent row's button for the column, or its first button.
 */
function verticalTarget(
  row: HTMLTableRowElement,
  button: HTMLButtonElement,
  down: boolean,
) {
  const column = Array.from(row.children).findIndex((cell) =>
    cell.contains(button),
  )
  const peer = down ? row.nextElementSibling : row.previousElementSibling
  return firstButton(columnCell(peer, column)) ?? firstButton(peer)
}

/**
 * Read the cell at a column position of an adjacent row.
 * @param peer - Adjacent row, absent beyond the grid.
 * @param column - Zero-based cell position.
 * @returns The cell, or nothing when the row or position is missing.
 */
function columnCell(peer: Element | null, column: number) {
  return peer ? peer.children[column] : undefined
}

/**
 * List the destination for every supported navigation key.
 * @param row - Row holding the focused button.
 * @param button - Focused map action.
 * @param down - Whether vertical movement goes to the following row.
 * @returns Destinations by key name, absent at a grid edge.
 */
function movements(
  row: HTMLTableRowElement,
  button: HTMLButtonElement,
  down: boolean,
): Record<string, Target> {
  const buttons = Array.from(row.querySelectorAll('button'))
  const index = buttons.indexOf(button)
  const vertical = verticalTarget(row, button, down)
  return {
    ArrowRight: buttons[index + 1],
    ArrowLeft: buttons[index - 1],
    Home: buttons[0],
    End: buttons.at(-1),
    ArrowDown: vertical,
    ArrowUp: vertical,
  }
}

/**
 * Keep the pressed cell and single tab stop consistent as the user moves.
 * @param table - Rendered activity grid.
 * @param selected - Current label from the controller.
 */
export function syncSelection(table: HTMLTableElement, selected: string) {
  const buttons = Array.from(table.querySelectorAll('button'))
  const start =
    buttons.find((button) => button.dataset.label === selected) ?? buttons[0]
  for (const button of buttons) {
    button.setAttribute(
      'aria-pressed',
      String(button.dataset.label === selected),
    )
    button.onfocus = () => {
      rove(buttons, button)
    }
    button.onkeydown = (event) => {
      navigate(button, event)
    }
  }
  rove(buttons, start)
}

/**
 * Leave a single tab stop on the current button.
 * @param buttons - Every action in the grid.
 * @param current - Button that keeps the tab stop, if any.
 */
function rove(
  buttons: readonly HTMLButtonElement[],
  current: HTMLButtonElement | undefined,
) {
  for (const item of buttons) item.tabIndex = item === current ? 0 : -1
}

/**
 * Update headers and rows in place so Lit can retain focus between adjustments.
 * @param table - Native grid over the decorative canvas.
 * @param buckets - Current page of activity.
 * @param layout - View options and callbacks.
 * @returns Measured month buttons to paint on the canvas.
 */
export function drawGrid(
  table: HTMLTableElement,
  buckets: ReturnType<typeof monthlyBuckets>[],
  layout: Layout,
) {
  table.setAttribute(
    'aria-label',
    text('tableLabel', { metric: layout.metric, group: layout.group }),
  )
  render(
    html`<thead>
        <tr>
          <th scope="col">${layout.group}</th>
          ${layout.months.map((month) => html`<th scope="col" title=${month}>${month.slice(5)}/${month.slice(2, 4)}</th>`)}
        </tr>
      </thead>
      <tbody>
        ${buckets.map((row) => gridRow(row, layout))}
      </tbody>`,
    table,
  )
  return Array.from(table.querySelectorAll<HTMLButtonElement>('td button'))
}
