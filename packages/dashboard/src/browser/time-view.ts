/** @file Assemble timeline controls, plot regions and playback controls independently of data updates. */
import { qualityMeasures } from '@commit-fit/reporting'
import { el } from './element.js'
import { activityTrack } from './activity-track.js'
import { fileMap } from './file-map.js'
import type { OpenCommits } from './time-inspector.js'
/**
 * Create a labeled selector from ordered options.
 * @param root - Parent control bar.
 * @param label - Accessible name.
 * @param options - Available options.
 * @returns Native select control.
 */
function chooser(root: HTMLElement, label: string, options: readonly string[]) {
  const select = el(el(root, 'label', label), 'select')
  for (const value of options) select.add(new Option(value))
  return select
}

/**
 * Mount metric choices and chart view modes.
 * @param panel - Timeline panel.
 * @returns Stable selectors, buttons and snapshot region.
 */
function choices(panel: HTMLElement) {
  const tools = el(panel, 'div', undefined, 'time-tools')
  const measure = chooser(tools, 'Measure', qualityMeasures)
  const scale = chooser(tools, 'Time scale', ['Year', 'Month', 'Day'])
  scale.selectedIndex = 1
  const rolling = chooser(tools, 'Rolling periods', ['3', '6', '12'])
  const broader = el(tools, 'button', 'All dates')
  const row = el(panel, 'div', undefined, 'row time-heading')
  const heading = el(row, 'h2')
  const modes = el(row, 'div', undefined, 'time-modes')
  modes.setAttribute('role', 'group')
  modes.setAttribute('aria-label', 'Time explorer view')
  const trend = el(modes, 'button', 'Trend')
  const files = el(modes, 'button', 'File map')
  const data = el(modes, 'button', 'Data table')
  const snapshot = el(panel, 'div', undefined, 'time-snapshot')
  const help = el(panel, 'details', undefined, 'reading-guide')
  el(help, 'summary', 'How to read this view')
  const note = el(help, 'small')

  return {
    measure,
    scale,
    rolling,
    broader,
    row,
    heading,
    modes,
    trend,
    files,
    data,
    snapshot,
    help,
    note,
  }
}
/**
 * Create a shared plotting and tabular region.
 * @param panel - Timeline panel.
 * @param open - Revision navigation callback.
 * @param pause - Suspend playback on map interaction.
 * @returns The graph and its accessible alternatives.
 */
function plots(panel: HTMLElement, open: OpenCommits, pause: () => void) {
  const frame = el(panel, 'div', undefined, 'time-frame')
  const chartArea = el(frame, 'div', undefined, 'time-chart')
  const plot = el(chartArea, 'div', undefined, 'quality-plot')
  plot.id = 'quality-plot'
  const legend = el(chartArea, 'div', undefined, 'quality-key')
  const map = fileMap(frame, open, pause)
  const tableArea = el(frame, 'div', undefined, 'inventory-table')
  tableArea.hidden = true
  tableArea.tabIndex = 0
  tableArea.setAttribute('role', 'region')
  tableArea.setAttribute('aria-label', 'Quality measurements')
  const detail = el(frame, 'div', undefined, 'time-readout')
  const numbers = el(detail, 'div')
  numbers.setAttribute('role', 'status')
  const closer = el(detail, 'button', 'Zoom in')
  const affected = el(detail, 'button', 'Open signals')

  return {
    frame,
    chartArea,
    plot,
    legend,
    map,
    tableArea,
    numbers,
    closer,
    affected,
  }
}
/**
 * Order transport controls before the visible plot in the keyboard sequence.
 * @param panel - Timeline panel.
 * @param frame - Chart and table region.
 * @returns Playback controls and current window count.
 */
function playback(panel: HTMLElement, frame: HTMLElement) {
  const controls = el(panel, 'div', undefined, 'time-controls')
  const play = el(controls, 'button', 'Play')
  const previous = el(controls, 'button', '←')
  previous.setAttribute('aria-label', 'Previous period')
  const track = activityTrack(controls)
  const { slider } = track
  const next = el(controls, 'button', '→')
  next.setAttribute('aria-label', 'Next period')
  const period = el(controls, 'select')
  const windowLabel = el(panel, 'small', undefined, 'time-window')
  panel.insertBefore(windowLabel, frame)
  period.setAttribute('aria-label', 'Selected period')
  panel.insertBefore(controls, frame)

  return { controls, play, previous, track, slider, next, period, windowLabel }
}
/**
 * Create persistent views and keyboard controls for one timeline.
 * @param root - Parent timeline section.
 * @param open - Revision navigation callback.
 * @param pause - Suspend playback on map interaction.
 * @returns All view handles for this controller.
 */
export function timeView(
  root: HTMLElement,
  open: OpenCommits,
  pause: () => void,
) {
  const panel = el(root, 'article', undefined, 'time-explorer')

  const settings = choices(panel)
  const surfaces = plots(panel, open, pause)
  const transport = playback(panel, surfaces.frame)
  const { help } = settings
  const insight = el(panel, 'div', undefined, 'row time-insight')
  const tip = el(insight, 'small', undefined, 'time-tip')
  const offset = el(insight, 'button', undefined, 'link')
  panel.append(help)
  el(
    help,
    'small',
    'Only active periods are shown. Dates use UTC commit time and exclude merges. Means require consecutive measured periods. Rates are weighted by eligible commits.',
    'time-method',
  )
  const context = el(panel, 'section', undefined, 'time-context')

  return { ...settings, ...surfaces, ...transport, tip, offset, context }
}
