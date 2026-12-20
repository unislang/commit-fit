/** @file Summarize dated evidence before mounting a bounded page of individual revisions. */
import { el } from './element.js'
import { paginate } from './pagination.js'

/**
 * Group observations by calendar year, month and outcome without adding per-commit DOM.
 * @param root - Author's evidence pane.
 * @param records - Eligible changes with their original dates.
 * @param groups - Outcome description and predicate.
 * @param render - Draw a single page of individual records after an explicit request.
 */
export function evidenceBrowser<T extends { date: string }>(
  root: HTMLElement,
  records: readonly T[],
  groups: {
    unit: string
    positive: string
    negative: string
    match: (item: T) => boolean
  },
  render: (host: HTMLElement, rows: T[]) => void,
) {
  const { unit, positive, negative, match } = groups
  const matched = records.reduce(
    (count, item) => count + Number(match(item)),
    0,
  )
  const box = el(root, 'div', undefined, 'evidence-browser')
  const overview = el(box, 'div', undefined, 'evidence-split')
  for (const [title, count] of [
    [positive, matched],
    [negative, records.length - matched],
  ] as const) {
    const part = el(overview, 'span')
    el(part, 'b', count.toLocaleString())
    part.append(' ' + title)
    el(part, 'i').style.width = String((count * 100) / records.length) + '%'
  }
  const actions = el(box, 'div', undefined, 'inline evidence-tools')
  const filter = el(el(actions, 'label', 'Show '), 'select')
  for (const [title, count] of [
    ['All ' + unit, records.length],
    [positive, matched],
    [negative, records.length - matched],
  ] as const) {
    el(filter, 'option', title + ' (' + count.toLocaleString() + ')')
  }
  const year = el(el(actions, 'label', 'Year '), 'select')
  el(year, 'option', 'All years').value = ''
  const years = new Set<string>()
  for (const record of records) years.add(period(record.date).slice(0, 4))
  for (const y of [...years].sort().reverse()) el(year, 'option', y)
  year.disabled = years.size < 2
  const toggle = el(actions, 'button', undefined, 'evidence-open')
  const caption = el(box, 'small')
  const plot = el(box, 'div', undefined, 'evidence-periods')
  const list = el(box, 'div', undefined, 'evidence-list')
  const pager = el(list, 'div')
  const rows = el(list, 'div')
  let month = ''
  let expanded = false
  /**
   * Compute period totals and the selected subset from the current controls.
   * @param annual - Aggregate across multiple years.
   * @returns Bucket frequencies and matching evidence records.
   */
  function collect(annual: boolean) {
    const counts = new Map<string, number>()
    const selected: T[] = []
    for (const record of records) {
      if (
        filter.selectedIndex &&
        match(record) !== (filter.selectedIndex === 1)
      )
        continue
      const key = period(record.date)
      if (year.value && !key.startsWith(year.value)) continue
      const bucket = annual ? key.slice(0, 4) : key
      counts.set(bucket, (counts.get(bucket) ?? 0) + 1)
      if (!month || key === month) selected.push(record)
    }
    return { counts, selected }
  }
  /**
   * Render at most twelve periods with a keyboard-accessible drill-down.
   * @param annual - Whether the bars represent whole years.
   * @param counts - Observation count for each time bucket.
   */
  function drawPeriods(annual: boolean, counts: ReadonlyMap<string, number>) {
    const periods = [...counts]
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-12)
    const peak = Math.max(1, ...periods.map(([, count]) => count))
    caption.textContent = periods.length
      ? (annual
          ? 'Select a year to see months'
          : 'Select a month to see changes') +
        (counts.size > 12 ? ' · Latest 12 shown' : '')
      : 'No changes in this group.'
    plot.replaceChildren()
    for (const [key, count] of periods) {
      const bar = el(plot, 'button')
      bar.setAttribute(
        'aria-label',
        key + ' · ' + count.toLocaleString() + ' ' + unit,
      )
      bar.setAttribute('aria-pressed', String(month === key))
      el(bar, 'b', count.toLocaleString())
      const track = el(bar, 'span')
      el(track, 'i').style.height = String((count * 100) / peak) + '%'
      bar.append(key)
      bar.onclick = () => {
        if (annual) year.value = key
        month = annual || month === key ? '' : key
        expanded = !annual
        draw()
        if (annual) year.focus()
        else toggle.focus()
      }
    }
  }
  /** Refresh the aggregate view and only mount a list on request. */
  function draw() {
    const annual = years.size > 1 && !year.value
    const { counts, selected } = collect(annual)
    drawPeriods(annual, counts)
    rows.replaceChildren()
    pager.replaceChildren()
    list.hidden = !expanded || !selected.length
    toggle.disabled = !selected.length
    toggle.setAttribute('aria-expanded', String(!list.hidden))
    toggle.textContent = list.hidden
      ? 'View ' + selected.length.toLocaleString() + ' changes'
      : 'Hide changes'
    if (!list.hidden) {
      el(
        rows,
        'small',
        (month || year.value || 'All years') +
          ' · ' +
          selected.length.toLocaleString() +
          ' ' +
          unit,
      )
      const body = el(rows, 'div')
      paginate(pager, selected.reverse(), unit, { size: 6 }, (page) => {
        body.replaceChildren()
        render(body, page)
      })
    }
  }
  toggle.onclick = () => {
    expanded = !expanded
    draw()
  }
  filter.onchange = () => {
    month = ''
    expanded = true
    draw()
  }
  year.onchange = () => {
    month = ''
    expanded = false
    draw()
  }
  draw()
}

/**
 * Normalize a calendar period and keep undated evidence reachable.
 * @param date - Stored contributor or correction date.
 * @returns ISO month or a distinct undated bucket.
 */
function period(date: string) {
  return /^\d{4}-(0[1-9]|1[0-2])/.test(date) ? date.slice(0, 7) : 'N/A'
}
