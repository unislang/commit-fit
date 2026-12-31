/** @file Drill into contributor outcomes through bounded calendar summaries and lazy history pages. */
import { html, render } from 'lit-html'
import { styleMap } from 'lit-html/directives/style-map.js'
import { el } from './element.js'
import { paginate } from './pagination.js'
import { number, text } from './locale.js'

const singular = {
  'eligible changes': 'eligible change',
  'linked changes': 'linked change',
  records: 'record',
} as const
type Unit = keyof typeof singular
type Groups<T> = {
  unit: Unit
  positive: string
  negative: string
  match: (item: T) => boolean
}
type Selection = {
  year: string
  month: string
  filter: number
  expanded: boolean
}
type Entry<T> = { record: T; month: string; year: string; matched: boolean }
type Draw<T> = (host: HTMLElement, rows: T[]) => void

/**
 * Normalize a calendar period and keep undated evidence reachable.
 * @param date - Stored contributor or correction date.
 * @returns ISO month or a distinct undated bucket.
 */
function period(date: string) {
  return /^\d{4}-(0[1-9]|1[0-2])/.test(date) ? date.slice(0, 7) : 'N/A'
}

/**
 * Evaluate predicates once and retain original report order.
 * @param records - Dated evidence.
 * @param groups - Outcome labels and predicate.
 * @returns Indexed evidence, year choices and totals.
 */
function summarize<T extends { date: string }>(
  records: readonly T[],
  groups: Groups<T>,
) {
  const entries = records.map((record) => {
    const month = period(record.date)
    return {
      record,
      month,
      year: month.slice(0, 4),
      matched: groups.match(record),
    }
  })
  const years = [...new Set(entries.map((e) => e.year))].sort().reverse()
  const count = entries.reduce((n, item) => n + Number(item.matched), 0)
  const outcomes = [
    { label: groups.positive, count },
    { label: groups.negative, count: records.length - count },
  ]
  return { entries, years, outcomes, total: records.length }
}

/**
 * Render outcome and year choices once to retain focus across drill-downs.
 * @param summary - Dated totals and available outcomes.
 * @param unit - Name of the evidence set.
 * @returns Static controls and independent plot and list hosts.
 */
function controls(summary: ReturnType<typeof summarize>, unit: Unit) {
  const { years, outcomes, total } = summary
  const options = [
    { label: text('allEvidence', { unit: text(unit) }), count: total },
    ...outcomes,
  ]
  return html`<div class="evidence-split">
      ${outcomes.map(({ label, count }) => html`<span><b>${number(count)}</b> ${label}<i style=${styleMap({ width: `${String((100 * count) / Math.max(1, total))}%` })}></i></span>`)}
    </div>
    <div class="inline evidence-tools">
      <label
        >${text('show')}
        <select>
          ${options.map((item) => html`<option>${text('labeledCount', item)}</option>`)}
        </select></label
      >
      <label
        >${text('year')}
        <select ?disabled=${years.length < 2}>
          <option value="">${text('allYears')}</option>
          ${years.map((year) => html`<option value=${year}>${year}</option>`)}
        </select></label
      ><button class="evidence-open"></button>
    </div>
    <small></small>
    <div class="evidence-periods"></div>
    <div class="evidence-list"></div>`
}

/**
 * Narrow evidence without changing the underlying records.
 * @param entries - Indexed changes.
 * @param state - Current outcome, year and month.
 * @param annual - Whether to show years instead of months.
 * @returns Matching rows and bucket frequencies.
 */
function collect<T>(
  entries: readonly Entry<T>[],
  state: Selection,
  annual: boolean,
) {
  const counts = new Map<string, number>()
  const scoped = entries.filter(
    (entry) =>
      inOutcome(state.filter, entry.matched) &&
      inPeriod(state.year, entry.year),
  )
  const buckets = scoped.map((entry) => (annual ? entry.year : entry.month))
  for (const bucket of buckets)
    counts.set(bucket, (counts.get(bucket) ?? 0) + 1)
  const selected = scoped
    .filter((entry) => inPeriod(state.month, entry.month))
    .map((entry) => entry.record)
  return { counts, selected }
}

/**
 * Check an outcome against the outcome filter.
 * @param filter - Zero for all, one for the positive and two for the negative outcome.
 * @param matched - Whether the record has the positive outcome.
 * @returns Whether the record belongs to the chosen outcome.
 */
function inOutcome(filter: number, matched: boolean) {
  return !filter || matched === (filter === 1)
}

/**
 * Check a calendar period against an optional choice.
 * @param chosen - Selected year or month, empty for any.
 * @param actual - Period of the record.
 * @returns Whether the record falls within the choice.
 */
function inPeriod(chosen: string, actual: string) {
  return !chosen || chosen === actual
}

/**
 * Require one control of the evidence template.
 * @param node - Element looked up in the mounted browser.
 * @returns The element.
 * @throws For an incomplete evidence template.
 */
function need<T>(node: T | null | undefined) {
  if (!node) throw Error('Incomplete evidence controls')
  return node
}

/**
 * Supply the same evidence description to screen readers and the expanded list.
 * @param key - Period of interest.
 * @param count - Number of records.
 * @param unit - Evidence type.
 * @returns Localized period and count.
 */
function labelFor(key: string, count: number, unit: Unit) {
  return text('bucket', {
    period: key,
    count,
    single: text(singular[unit]),
    many: text(unit),
  })
}

/**
 * Bound the visible calendar to twelve actionable periods.
 * @param counts - Frequencies per period.
 * @param month - Highlighted month.
 * @param unit - Evidence type.
 * @param choose - Drill into a selected period.
 * @returns Ordered bar buttons with the exact totals.
 */
function bars(
  counts: ReadonlyMap<string, number>,
  month: string,
  unit: Unit,
  choose: (key: string) => void,
) {
  const periods = [...counts].sort(([a], [b]) => a.localeCompare(b)).slice(-12)
  const peak = Math.max(1, ...periods.map(([, count]) => count))
  return periods.map(
    ([key, count]) =>
      html`<button
        aria-label=${labelFor(key, count, unit)}
        aria-pressed=${String(month === key)}
        @click=${() => {
          choose(key)
        }}
      >
        <b>${number(count)}</b
        ><span
          ><i
            style=${styleMap({ height: `${String((count * 100) / peak)}%` })}
          ></i></span
        >${key}
      </button>`,
  )
}

/**
 * Resolve handles inside a single isolated contributor panel.
 * @param box - Mounted browser.
 * @returns Calendar and disclosure controls.
 * @throws For an incomplete evidence template.
 */
function bindings(box: HTMLElement) {
  const [filter, year] = box.querySelectorAll('select')
  return {
    filter: need(filter),
    year: need(year),
    toggle: need(box.querySelector('button')),
    caption: need(box.querySelector('small')),
    plot: need(box.querySelector<HTMLElement>('.evidence-periods')),
    list: need(box.querySelector<HTMLElement>('.evidence-list')),
  }
}
type UI = ReturnType<typeof bindings>

type Update = (changes: Partial<Selection>) => void

/**
 * Synchronize the record list and its toggle with the disclosure state.
 * @param ui - Evidence region and toggle.
 * @param open - Whether a nonempty list is expanded.
 * @param count - Number of matching records.
 */
function disclose(ui: UI, open: boolean, count: number) {
  const { toggle, list } = ui
  list.hidden = !open
  toggle.disabled = !count
  toggle.setAttribute('aria-expanded', String(open))
  toggle.textContent = open
    ? text('hideChanges')
    : text('viewChanges', { count })
}

/**
 * Name the narrowest selected period.
 * @param state - Current date filters.
 * @returns The month, else the year, else a label for all years.
 */
function scopeName(state: Selection) {
  return state.month || state.year || text('allYears')
}

/**
 * Narrow the calendar to a chosen year and return focus to the year selector.
 * @param ui - Current browser.
 * @param update - State transition function.
 * @param key - Chosen year.
 */
function openYear(ui: UI, update: Update, key: string) {
  ui.year.value = key
  update({ year: ui.year.value, month: '', expanded: false })
  ui.year.focus()
}

/**
 * Expand the records of a month, or clear the month when it is chosen again.
 * @param ui - Current browser.
 * @param update - State transition function.
 * @param month - Month to show, empty to clear the choice.
 */
function openMonth(ui: UI, update: Update, month: string) {
  update({ year: ui.year.value, month, expanded: true })
  ui.toggle.focus()
}

/**
 * Render individual records only while a nonempty disclosure is open.
 * @param ui - Evidence region and toggle.
 * @param selected - Fresh query results in report order.
 * @param state - Current disclosure and date filters.
 * @param unit - Type of displayed evidence.
 * @param draw - Render one page.
 */
function details<T>(
  ui: UI,
  selected: T[],
  state: Selection,
  unit: Unit,
  draw: Draw<T>,
) {
  const { list } = ui
  const count = selected.length
  list.replaceChildren()
  disclose(ui, state.expanded && count > 0, count)
  if (list.hidden) return
  const pager = el(list, 'div')
  el(list, 'small', labelFor(scopeName(state), count, unit))
  const body = el(list, 'div')
  paginate(pager, selected.reverse(), text(unit), { size: 6 }, (page) => {
    body.replaceChildren()
    draw(body, page)
  })
}

/**
 * Ask for the kind of period the bars currently offer.
 * @param annual - Whether the bars show years.
 * @returns Instruction to select a year or a month.
 */
function periodPrompt(annual: boolean) {
  return text(annual ? 'selectYear' : 'selectMonth')
}

/**
 * Describe the current scope and any display limit.
 * @param annual - Whether the bars show years.
 * @param count - Number of buckets before truncation.
 * @returns Accessible instructions.
 */
function caption(annual: boolean, count: number) {
  if (!count) return text('noChanges')
  const prompt = periodPrompt(annual)
  return count > 12 ? text('latest', { prompt }) : prompt
}
/**
 * Keep the period selector and accessible caption synchronized with each filter.
 * @param ui - Current browser.
 * @param summary - Original totals and indexed evidence.
 * @param unit - Evidence type.
 * @param draw - Render a page of results.
 * @returns State transition function.
 */
function controller<T extends { date: string }>(
  ui: UI,
  summary: ReturnType<typeof summarize<T>>,
  unit: Unit,
  draw: Draw<T>,
) {
  let state: Selection = { year: '', month: '', expanded: false, filter: 0 }
  /**
   * Apply one action and update only the affected views.
   * @param changes - Updated filter or selection.
   */
  function update(changes: Partial<Selection>) {
    state = { ...state, ...changes }
    const annual = summary.years.length > 1 && !state.year
    const { counts, selected } = collect(summary.entries, state, annual)
    ui.caption.textContent = caption(annual, counts.size)
    render(
      bars(counts, state.month, unit, (key) => {
        if (annual) openYear(ui, update, key)
        else openMonth(ui, update, state.month === key ? '' : key)
      }),
      ui.plot,
    )
    details(ui, selected, state, unit, draw)
  }
  ui.toggle.onclick = () => {
    update({ expanded: !state.expanded })
  }
  return update
}

/**
 * Mount a calendar before exposing the detailed history.
 * @param root - Contributor evidence pane.
 * @param records - Eligible changes with their original dates.
 * @param groups - Outcome descriptions and predicate.
 * @param draw - Draw one page of individual records on request.
 * @throws For an incomplete evidence template.
 */
export function evidenceBrowser<T extends { date: string }>(
  root: HTMLElement,
  records: readonly T[],
  groups: Groups<T>,
  draw: Draw<T>,
) {
  const box = el(root, 'div', undefined, 'evidence-browser')
  const summary = summarize(records, groups)
  render(controls(summary, groups.unit), box)
  const ui = bindings(box)
  const update = controller(ui, summary, groups.unit, draw)
  ui.filter.onchange = () => {
    update({ filter: ui.filter.selectedIndex, month: '', expanded: true })
  }
  ui.year.onchange = () => {
    update({ year: ui.year.value, month: '', expanded: false })
  }
  update({})
}
