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
    const amount = Object.is(metric, Measure.Lines)
      ? commit.added + commit.deleted
      : 1
    totals.set(month, (totals.get(month) ?? 0) + amount)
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
  const details = context ? ` · ${context.explanation}` : ''
  const count = layout.value(items)
  const { fill, deep, mark } = appearance(
    context,
    shade(count, layout.maximum),
    layout.relative,
  )
  const selection = { label, rows: items, context: context?.explanation }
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
  const buttons = Array.from(row.querySelectorAll('button'))
  const index = buttons.indexOf(button)
  const column = Array.from(row.children).findIndex((cell) =>
    cell.contains(button),
  )
  const peer =
    event.key === 'ArrowDown'
      ? row.nextElementSibling
      : row.previousElementSibling
  const vertical =
    peer?.children[column]?.querySelector('button') ??
    peer?.querySelector('button')
  const targets: Record<string, HTMLButtonElement | undefined | null> = {
    ArrowRight: buttons[index + 1],
    ArrowLeft: buttons[index - 1],
    Home: buttons[0],
    End: buttons.at(-1),
    ArrowDown: vertical,
    ArrowUp: vertical,
  }
  if (!Object.hasOwn(targets, event.key)) return
  event.preventDefault()
  targets[event.key]?.focus()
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
    button.tabIndex = button === start ? 0 : -1
    button.onfocus = () => {
      for (const item of buttons) item.tabIndex = item === button ? 0 : -1
    }
    button.onkeydown = (event) => {
      navigate(button, event)
    }
  }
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
