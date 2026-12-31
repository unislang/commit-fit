/** @file Show the numbers, history and commits behind the map's selected file or open folder. */
import { html, nothing } from 'lit-html'
import type { CodebaseNode, ConcernKey } from '@commit-fit/reporting'
import type { ColorMode } from './codebase-options.js'
import { concernCopy } from './concerns.js'
import { signedAmount } from './growth-chart.js'
import { number } from './locale.js'
import { sparkline } from './sparkline.js'

export type MapMode = 'map' | 'list'

/** Everything the map shows for one period, folder and selection. */
export interface MapModel {
  periods: readonly string[]
  index: number
  playing: boolean
  folder: string
  mode: MapMode
  color: ColorMode
  concern: ConcernKey
  nodes: readonly CodebaseNode[]
  hiddenNodes: number
  ranked: readonly CodebaseNode[]
  hiddenRanked: number
  focus: CodebaseNode
  trail: readonly number[]
  everChanged: readonly string[]
}

/** Commands raised by the map's controls. */
export interface MapActions {
  play: () => void
  seek: (index: number) => void
  go: (folder: string) => void
  locate: (folder: string, path: string) => void
  more: () => void
  select: (path: string) => void
  setMode: (mode: MapMode) => void
  setColor: (color: ColorMode) => void
  open: (label: string, ids: string[]) => void
}

/**
 * Name the focused path for labels.
 * @param model - Current map state.
 * @returns The path, or a name for the repository root.
 */
const focusName = (model: MapModel) => model.focus.path || 'Repository'

/**
 * Read the label of the period on screen.
 * @param model - Current map state.
 * @returns The period, or an empty string for an empty history.
 */
const periodLabel = (model: MapModel) => model.periods[model.index] ?? ''

/**
 * Render a detail action only when it has something to open.
 * @param cls - Style hook.
 * @param label - Visible caption.
 * @param show - Whether the action applies.
 * @param run - Command to execute.
 * @returns Button template or nothing.
 */
function action(cls: string, label: string, show: boolean, run: () => void) {
  return show
    ? html`<button class=${cls} @click=${run}>${label}</button>`
    : nothing
}

/**
 * Offer the revisions behind the focused path and a route back to the map.
 * @param model - Current map state.
 * @param actions - Map commands.
 * @returns Action templates.
 */
function detailActions(model: MapModel, actions: MapActions) {
  const { focus, everChanged } = model
  const when = periodLabel(model)
  const name = focusName(model)
  const parent = focus.path.slice(0, focus.path.lastIndexOf('/') + 1)
  return [
    action(
      'cb-open',
      `Open ${number(focus.commits.length)} from ${when}`,
      focus.commits.length > 0,
      () => {
        actions.open(`${name} · ${when}`, [...focus.commits])
      },
    ),
    action(
      'cb-all',
      `Open all ${number(everChanged.length)} commits`,
      everChanged.length > 0,
      () => {
        actions.open(name, [...everChanged])
      },
    ),
    action(
      'cb-locate',
      'Show its folder on the map',
      !focus.folder && model.mode === 'list',
      () => {
        actions.locate(parent, focus.path)
      },
    ),
  ]
}

/**
 * Show how the focused path's total moved across the periods that changed it.
 * @param trail - Total after each changed period.
 * @param label - Name of the followed measure.
 * @returns Trend template or nothing for a single observation.
 */
function trailNote(trail: readonly number[], label: string) {
  if (trail.length < 2) return nothing
  return html`<div class="cb-trail">
    ${sparkline(trail)}<small
      >${label} ${number(Number(trail[0]))} → ${number(Number(trail.at(-1)))}
      over ${number(trail.length)} changed periods</small
    >
  </div>`
}

/**
 * Add the followed concern's total beside the standing measures, unless it is complexity.
 * @param model - Current map state.
 * @returns A definition pair or nothing.
 */
function followed(model: MapModel) {
  if (model.concern === 'complexity') return nothing
  return html`<div class="cb-followed">
    <dt>${concernCopy[model.concern].map}</dt>
    <dd>${number(model.focus.total)}</dd>
  </div>`
}

/**
 * Word the followed concern's movement inside the period, unless it is complexity.
 * @param model - Current map state.
 * @returns Text appended to the period line.
 */
function periodShare(model: MapModel) {
  if (model.concern === 'complexity') return ''
  const label = concernCopy[model.concern].map.toLowerCase()
  return ` · ${label} ${signedAmount(model.focus.recent)}`
}

/**
 * Word what the period changed in the focused path.
 * @param model - Current map state.
 * @returns Lines, complexity and the followed concern moved, or a note that nothing changed.
 */
function periodLine(model: MapModel) {
  const { focus } = model
  return focus.commits.length
    ? `+${number(focus.added)} −${number(focus.deleted)} lines · complexity ${signedAmount(focus.growth)}${periodShare(model)}`
    : 'Unchanged in this period'
}

/**
 * Summarize the selected file, or the open folder, with its period movement and history.
 * @param model - Current map state.
 * @param actions - Map commands.
 * @returns Detail panel template.
 */
export function detail(model: MapModel, actions: MapActions) {
  const { focus, trail } = model
  const kind = focus.folder ? 'Folder' : 'File'
  return html`<aside class="cb-detail" aria-live="polite">
    <small>${kind} · ${periodLabel(model)}</small>
    <b class="mono">${focusName(model)}</b>
    <dl>
      <div>
        <dt>Lines</dt>
        <dd>${number(focus.lines)}</dd>
      </div>
      <div>
        <dt>Complexity</dt>
        <dd>${number(focus.complexity)}</dd>
      </div>
      <div>
        <dt>Files</dt>
        <dd>${number(focus.files)}</dd>
      </div>
      ${followed(model)}
    </dl>
    <p class="cb-period">${periodLine(model)}</p>
    ${trailNote(trail, concernCopy[model.concern].map)}${detailActions(
      model,
      actions,
    )}
  </aside>`
}
