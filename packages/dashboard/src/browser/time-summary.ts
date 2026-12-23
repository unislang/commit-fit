/** @file Present the selected UTC interval and an equivalent accessible measurement table. */
import type { Period } from '@commit-fit/reporting'
import { el } from './element.js'
import { number } from './time-inspector.js'
/**
 * Describe a change from a comparable period in score or percentage points.
 * @param current - Closing measurement for the selected period.
 * @param prior - Measurement for its calendar predecessor.
 * @param cc - Whether the values are complexity scores.
 * @returns A signed difference or a missing-data marker.
 */
function difference(current: number | null, prior: number | null, cc: boolean) {
  if (current === null || prior === null) return '—'
  const diff = current - prior
  return (diff > 0 ? '+' : '') + number(diff) + (cc ? '' : ' pp')
}

/**
 * Show the active metric and the previous comparable period.
 * @param snapshot - Summary host.
 * @param point - Active time bucket.
 * @param scale - Calendar granularity.
 * @param change - Formatted change from the previous observation.
 * @param caption - Displayed measurement.
 */
function headline(
  snapshot: HTMLElement,
  point: Period,
  scale: string,
  change: string,
  caption: string,
) {
  snapshot.replaceChildren()
  el(snapshot, 'b', [point.date, caption].join(' · '))
  el(
    snapshot,
    'span',
    change === '—'
      ? 'No prior comparison'
      : [change, 'vs prior', scale.toLowerCase()].join(' '),
  )
}
type Readout = {
  numbers: HTMLElement
  snapshot: HTMLElement
  scale: string
  rolling: string
}
/**
 * Render the active period and its denominator.
 * @param view - Readout elements and display settings.
 * @param point - Highlighted observation.
 * @param cc - Whether the observation is complexity.
 * @param prior - Prior comparable measurement.
 */
export function readout(
  view: Readout,
  point: Period,
  cc: boolean,
  prior: number | null,
) {
  const { numbers, snapshot, scale } = view
  const suffix = cc ? '' : '%'
  /**
   * Format a measurement for the selected metric.
   * @param v - Observed value.
   * @returns Formatted value with appropriate unit.
   */
  const fmt = (v: number | null) => number(v) + (v === null ? '' : suffix)
  el(
    numbers,
    'small',
    point.date + ' · ' + (cc ? 'Closing balance' : 'Affected share'),
  )
  const change = difference(point.close, prior, cc)

  const value = point.close === null ? 'unmeasured' : fmt(point.close)
  headline(
    snapshot,
    point,
    scale,
    change,
    [cc ? 'Balance' : 'Affected', value].join(' '),
  )
  el(numbers, 'strong', fmt(point.close))
  statistics(view, point, cc, change, fmt(point.average))
}
/**
 * Show period denominators and any observed range.
 * @param view - Active readout elements and calendar options.
 * @param point - Selected time interval.
 * @param cc - Whether to show the complexity range.
 * @param change - Signed change with units.
 * @param average - Moving average with units.
 */
function statistics(
  view: Readout,
  point: Period,
  cc: boolean,
  change: string,
  average: string,
) {
  const { numbers, scale, rolling } = view
  const list = el(numbers, 'dl')
  /**
   * Append a labeled observation to the period summary.
   * @param label - Statistic label.
   * @param value - Display value.
   */
  function stat(label: string, value: string) {
    el(list, 'dt', label)
    el(list, 'dd', value)
  }
  stat('vs prior ' + scale.toLowerCase(), change)
  stat(rolling + '-period mean', average)
  stat('Measured', number(point.eligible) + ' / ' + number(point.rows.length))
  if (cc && point.eligible) {
    stat('Open', number(point.open))
    stat('Low – high', number(point.low) + ' – ' + number(point.high))
    stat(
      'Increases / decreases',
      '+' + number(point.increases) + ' / −' + number(point.decreases),
    )
  }
}

/**
 * Explain the magnitude of changes behind the closing balance or affected share.
 * @param tip - Visible explanation.
 * @param point - Selected period.
 * @param cc - Whether the measurement tracks complexity.
 */
export function describeMovement(tip: HTMLElement, point: Period, cc: boolean) {
  tip.textContent = !point.eligible
    ? 'No eligible changes in this period. Missing measurements are shown as gaps.'
    : cc
      ? 'Net change ' +
        number(point.increases - point.decreases) +
        ' · Total movement ' +
        number(point.increases + point.decreases) +
        ' (+' +
        number(point.increases) +
        ' / −' +
        number(point.decreases) +
        ')'
      : String(point.selected.length) +
        ' affected commits out of ' +
        String(point.eligible) +
        ' measured. Differences are in percentage points.'
}

/**
 * Return comparable values in header order.
 * @param p - One time bucket.
 * @param cc - Whether open, low, high and close are available.
 * @returns Numeric cells preserving missing evidence.
 */
function values(p: Period, cc: boolean) {
  const stats = cc
    ? [p.open, p.low, p.high, p.close, p.increases - p.decreases]
    : [p.selected.length, p.close]
  return [
    p.rows.length,
    p.eligible,
    ...stats.map((n) => (p.eligible ? n : null)),
    p.average,
  ]
}
/**
 * Render the visible time window as a keyboard-accessible table.
 * @param tableArea - Table region.
 * @param visible - Current page.
 * @param scale - Calendar unit.
 * @param cc - Whether this view shows complexity.
 * @param select - Activate the chosen period.
 */
export function periodTable(
  tableArea: HTMLElement,
  visible: Period[],
  scale: string,
  cc: boolean,
  select: (index: number) => void,
) {
  tableArea.replaceChildren()
  const table = el(tableArea, 'table')
  const header = table.createTHead().insertRow()

  for (const label of [
    scale,
    'Commits',
    'Measured',
    ...(cc ? ['Open', 'Low', 'High', 'Close', 'Net'] : ['Affected', 'Rate %']),
    'Mean',
  ])
    el(header, 'th', label).scope = 'col'
  const body = table.createTBody()
  for (const [i, p] of visible.entries()) {
    const tr = body.insertRow()
    const button = el(tr.insertCell(), 'button', p.date, 'link')
    button.setAttribute('aria-pressed', 'false')

    button.onclick = () => {
      select(i)
    }
    for (const n of values(p, cc)) tr.insertCell().textContent = number(n)
  }
}
