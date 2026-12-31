/** @file Present headline health signals with a prior-window comparison, a trend and their evidence. */
import { html, nothing, render } from 'lit-html'
import type { Vital, VitalKey, Vitals } from '@commit-fit/reporting'
import { number } from './locale.js'
import { countTo, reveal, showText } from './motion.js'
import { sparkline } from './sparkline.js'

type Open = (label: string, ids: string[]) => void
type Copy = { label: string; help: string; unit: Unit }

const copy: Record<VitalKey, Copy> = {
  complexity: {
    label: 'Complexity added',
    help: 'Net cyclomatic complexity across compared changes',
    unit: 'count',
  },
  flagged: {
    label: 'Flagged commits',
    help: 'Share of commits with at least one finding',
    unit: 'percent',
  },
  corrective: {
    label: 'Corrective work',
    help: 'Share of fixes, reverts and regressions',
    unit: 'percent',
  },
  untested: {
    label: 'Untested changes',
    help: 'Share of source changes with no test change',
    unit: 'percent',
  },
  size: {
    label: 'Typical commit size',
    help: 'Median lines added plus deleted',
    unit: 'lines',
  },
}

type Unit = 'count' | 'percent' | 'lines'

const formats: Record<Unit, (value: number) => string> = {
  /**
   * Show a share to one decimal place.
   * @param value - Percentage.
   * @returns Text ending in a percent sign.
   */
  percent: (value) => number(Math.round(value * 10) / 10) + '%',
  /**
   * Show a whole number of lines.
   * @param value - Line count.
   * @returns Text ending in the unit.
   */
  lines: (value) => number(Math.round(value)) + ' lines',
  /**
   * Show a whole number with an explicit plus for growth.
   * @param value - Signed amount.
   * @returns Signed text.
   */
  count: (value) => (value > 0 ? '+' : '') + number(Math.round(value)),
}

/**
 * Format a signal in its own unit, signing net complexity.
 * @param key - Signal identifier.
 * @param value - Measured value.
 * @returns Display text.
 */
export function vitalValue(key: VitalKey, value: number) {
  return formats[copy[key].unit](value)
}

/**
 * Word a window length.
 * @param days - Length of each window.
 * @returns A count with a singular or plural unit.
 */
function spanText(days: number) {
  return number(days) + (days === 1 ? ' day' : ' days')
}

/**
 * Explain a comparison that cannot be made.
 * @param vital - Compared signal.
 * @param span - Wording for one window.
 * @returns A neutral note, or undefined when both windows were measured.
 */
function unmeasured(vital: Vital, span: string) {
  if (vital.current === null)
    return { tone: 'none', text: 'Not measured in the last ' + span }
  if (vital.previous === null)
    return { tone: 'none', text: 'No earlier ' + span + ' to compare' }
  return undefined
}

/**
 * Name the unit of a difference between two values of a signal.
 * @param key - Signal identifier.
 * @returns Percentage points for shares, nothing otherwise.
 */
const pointUnit = (key: VitalKey) =>
  copy[key].unit === 'percent' ? ' pts' : ''

/**
 * Word a measured difference with a direction symbol.
 * @param key - Signal identifier.
 * @param change - Current value minus the prior value.
 * @param span - Wording for one window.
 * @returns Tone and sentence for the comparison line.
 */
function moved(key: VitalKey, change: number, span: string) {
  if (Math.abs(change) < 0.05)
    return { tone: 'steady', text: '= Same as the prior ' + span }
  const amount = number(Math.round(Math.abs(change) * 10) / 10) + pointUnit(key)
  return change > 0
    ? { tone: 'up', text: `↑ ${amount} more than the prior ${span}` }
    : { tone: 'down', text: `↓ ${amount} less than the prior ${span}` }
}

/**
 * Describe the movement against the prior window in words and a symbol, never by color alone.
 * @param vital - Compared signal.
 * @param days - Length of each window.
 * @returns Tone and sentence for the comparison line.
 */
export function comparison(vital: Vital, days: number) {
  const span = spanText(days)
  const change = Number(vital.current) - Number(vital.previous)
  return unmeasured(vital, span) ?? moved(vital.key, change, span)
}

/**
 * Render one signal with its number, comparison, trend and drill-down.
 * @param vital - Compared signal.
 * @param days - Length of each window.
 * @param open - Open the revisions behind the number.
 * @returns A tile template.
 */
function tile(vital: Vital, days: number, open: Open) {
  const { label, help } = copy[vital.key]
  const { tone, text } = comparison(vital, days)
  const count = vital.commits.length
  return html`<div class="vital" data-key=${vital.key} data-tone=${tone}>
    <div class="vital-head"><b>${label}</b>${sparkline(vital.series)}</div>
    <strong data-vital></strong>
    <span class="vital-delta">${text}</span>
    <small>${help}</small>
    ${
      count
        ? html`<button
            class="link"
            @click=${() => {
              open(label, vital.commits)
            }}
          >
            Open ${number(count)} ${count === 1 ? 'commit' : 'commits'}
          </button>`
        : nothing
    }
  </div>`
}

/**
 * State the two compared windows.
 * @param data - Signals and compared windows.
 * @returns A sentence naming the windows, or a note for an undated selection.
 */
function windowText(data: Vitals) {
  const span = spanText(data.days)
  return data.to
    ? `Last ${span} (${data.from} – ${data.to}) compared with the ${span} before · UTC`
    : 'No dated commits in this selection'
}

/**
 * Show one signal's number, counting to it when it changed.
 * @param value - Element showing the number.
 * @param vital - Compared signal.
 */
function fill(value: HTMLElement, vital: Vital) {
  if (vital.current === null) {
    delete value.dataset.value
    showText(value, '—')
    return
  }
  countTo(value, vital.current, (n) => vitalValue(vital.key, n))
}

/**
 * Refresh the signal tiles for a selection and animate changed numbers.
 * @param root - Dedicated host inside the story section.
 * @param data - Signals and compared windows.
 * @param open - Open a labeled set of revisions.
 */
export function drawVitals(root: HTMLElement, data: Vitals, open: Open) {
  const first = !root.childElementCount
  render(
    html`<p class="vital-window">${windowText(data)}</p>
      <div class="vital-grid">
        ${data.items.map((vital) => tile(vital, data.days, open))}
      </div>`,
    root,
  )
  const tiles = [...root.querySelectorAll<HTMLElement>('.vital')]
  tiles.forEach((node, index) => {
    const vital = data.items[index]
    const value = node.querySelector<HTMLElement>('[data-vital]')
    if (value && vital) fill(value, vital)
  })
  if (first) reveal(tiles)
}
