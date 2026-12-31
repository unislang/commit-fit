/** @file Lay out the codebase map's time controls, folder trail, ranked files and detail panel. */
import { html, nothing } from 'lit-html'
import { styleMap } from 'lit-html/directives/style-map.js'
import type { CodebaseNode } from '@commit-fit/reporting'
import { concernCopy } from './concerns.js'
import { colorModes, describe, legend, tone } from './codebase-options.js'
import { signedAmount } from './growth-chart.js'
import { number } from './locale.js'
import {
  detail,
  type MapActions,
  type MapMode,
  type MapModel,
} from './codebase-detail.js'

export type { MapActions, MapMode, MapModel } from './codebase-detail.js'

/**
 * Read the value of the form control that raised an event.
 * @param event - Input or change event.
 * @returns The control's value, or an empty string for any other target.
 */
export function controlValue(event: Event) {
  const { target } = event
  return target instanceof HTMLInputElement ||
    target instanceof HTMLSelectElement
    ? target.value
    : ''
}

/**
 * Render a single-step button that disables at either end of history.
 * @param label - Accessible name.
 * @param symbol - Visible arrow.
 * @param target - Period the button moves to.
 * @param model - Current map state.
 * @param actions - Map commands.
 * @returns Step button template.
 */
function stepButton(
  label: string,
  symbol: string,
  target: number,
  model: MapModel,
  actions: MapActions,
) {
  return html`<button
    aria-label=${label}
    ?disabled=${target < 0 || target >= model.periods.length}
    @click=${() => {
      actions.seek(target)
    }}
  >
    ${symbol}
  </button>`
}

/**
 * State the period on screen and its position in the history.
 * @param model - Current map state.
 * @returns Output template.
 */
function clock(model: MapModel) {
  const { periods, index } = model
  return html`<output class="cb-when"
    ><b>${periods[index] ?? 'No dated commits'}</b>
    <small
      >${number(Math.min(index + 1, periods.length))} of
      ${number(periods.length)}</small
    ></output
  >`
}

/**
 * Render play, step and scrub controls with the current period stated in text.
 * @param model - Current map state.
 * @param actions - Map commands.
 * @returns Transport template.
 */
function transport(model: MapModel, actions: MapActions) {
  const { periods, index, playing } = model
  const last = periods.length - 1
  return html`<div class="cb-time" role="group" aria-label="Move through time">
    <button class="cb-play" ?disabled=${last < 1} @click=${actions.play}>
      ${playing ? 'Pause' : 'Play'}
    </button>
    ${stepButton('Previous period', '←', index - 1, model, actions)}
    <input
      type="range"
      aria-label="Period"
      min="0"
      max=${Math.max(0, last)}
      .value=${String(index)}
      aria-valuetext=${periods[index] ?? ''}
      @input=${(event: Event) => {
        actions.seek(Number(controlValue(event)))
      }}
    />
    ${stepButton('Next period', '→', index + 1, model, actions)} ${clock(model)}
  </div>`
}

/**
 * Split a folder prefix into cumulative breadcrumb targets.
 * @param folder - Directory prefix ending in a slash, or empty for the root.
 * @returns Label and prefix for the root and each ancestor.
 */
export function crumbs(folder: string) {
  const parts = folder.split('/').filter(Boolean)
  return [
    { label: 'Repository', path: '' },
    ...parts.map((label, index) => ({
      label,
      path: parts.slice(0, index + 1).join('/') + '/',
    })),
  ]
}

/**
 * Render the folder trail from the repository root to the open folder.
 * @param model - Current map state.
 * @param actions - Map commands.
 * @returns Breadcrumb template.
 */
function breadcrumb(model: MapModel, actions: MapActions) {
  const trail = crumbs(model.folder)
  return html`<nav class="cb-crumbs" aria-label="Folder">
    ${trail.map(
      (crumb, index) =>
        html`<button
            class="link"
            aria-current=${index === trail.length - 1 ? 'location' : nothing}
            @click=${() => {
              actions.go(crumb.path)
            }}
          >
            ${crumb.label}</button
          >${index < trail.length - 1 ? html`<span>/</span>` : nothing}`,
    )}
  </nav>`
}

/**
 * Render the folder trail with the color and view choices.
 * @param model - Current map state.
 * @param actions - Map commands.
 * @returns Toolbar template.
 */
function tools(model: MapModel, actions: MapActions) {
  return html`<div class="cb-tools">
    ${breadcrumb(model, actions)}
    <label class="inline"
      >Tile color<select
        class="cb-color"
        @change=${(event: Event) => {
          const value = controlValue(event)
          actions.setColor(value === 'change' ? 'change' : 'level')
        }}
      >
        ${colorModes(model.concern).map(
          ([value, label]) =>
            html`<option value=${value} ?selected=${value === model.color}>
              ${label}
            </option>`,
        )}
      </select></label
    >
    <div class="cb-modes" role="group" aria-label="View">
      ${modeButton(model, actions, 'map', 'Map · top down')}
      ${modeButton(model, actions, 'list', 'Ranked files · bottom up')}
    </div>
  </div>`
}

/**
 * Render one view toggle as a pressed-state button.
 * @param model - Current map state.
 * @param actions - Map commands.
 * @param mode - View the button selects.
 * @param label - Visible caption.
 * @returns Toggle template.
 */
function modeButton(
  model: MapModel,
  actions: MapActions,
  mode: MapMode,
  label: string,
) {
  return html`<button
    data-mode=${mode}
    aria-pressed=${String(model.mode === mode)}
    @click=${() => {
      actions.setMode(mode)
    }}
  >
    ${label}
  </button>`
}

const arrows = new Map([
  [1, '↑ '],
  [-1, '↓ '],
])

/**
 * Mark the followed concern's movement in the period with a symbol and signed amount.
 * @param node - Folder or file at the selected period.
 * @returns Short text such as "↑ +3", "• changed" or an empty string.
 */
export function movement(node: CodebaseNode) {
  const arrow = arrows.get(Math.sign(node.recent))
  if (arrow) return arrow + signedAmount(node.recent)
  return node.commits.length ? '• changed' : ''
}

/**
 * Render one ranked file with a bar proportional to the most affected file shown.
 * @param node - File at the selected period.
 * @param max - Largest total in the list.
 * @param model - Current map state.
 * @param actions - Map commands.
 * @returns List item template.
 */
function rankRow(
  node: CodebaseNode,
  max: number,
  model: MapModel,
  actions: MapActions,
) {
  return html`<li>
    <button
      aria-pressed=${String(node.path === model.focus.path)}
      @click=${() => {
        actions.select(node.path)
      }}
    >
      <span class="mono">${node.path.slice(model.folder.length)}</span>
      <i
        style=${styleMap({
          width: `${String((100 * node.total) / max)}%`,
          background: tone(node, { mode: 'level', concern: model.concern }, max)
            .color,
        })}
      ></i>
      <b>${number(node.total)}</b>
      <small>${number(node.lines)} lines</small>
      <small class="cb-move">${movement(node)}</small>
    </button>
  </li>`
}

/**
 * Rank files under the current folder by the followed concern.
 * @param model - Current map state.
 * @param actions - Map commands.
 * @returns Ordered list template.
 */
function ranking(model: MapModel, actions: MapActions) {
  const { ranked, hiddenRanked } = model
  const max = Math.max(1, ...ranked.map((n) => n.total))
  const measure = concernCopy[model.concern].map.toLowerCase()
  return html`<div class="cb-rank" ?hidden=${model.mode !== 'list'}>
    <ol>
      ${
        model.mode === 'list'
          ? ranked.map((node) => rankRow(node, max, model, actions))
          : nothing
      }
    </ol>
    <small role="status"
      >${
        ranked.length
          ? `Top ${number(ranked.length)} of ${number(ranked.length + hiddenRanked)} files by ${measure}`
          : 'No files here at this period'
      }</small
    >
    <button
      class="cb-more"
      type="button"
      ?hidden=${!hiddenRanked}
      @click=${actions.more}
    >
      Show more files
    </button>
  </div>`
}

/**
 * Explain the fill colors beside the map.
 * @param model - Current map state.
 * @returns Legend template.
 */
function key(model: MapModel) {
  const look = { mode: model.color, concern: model.concern }
  return html`<div class="cb-key">
    <span>Area: lines</span>
    <span>Color: ${concernCopy[model.concern].map.toLowerCase()}</span>
    ${legend(look).map(
      (entry) =>
        html`<span
          ><i style=${styleMap({ background: entry.color })}></i
          >${entry.label}</span
        >`,
    )}
  </div>`
}

/**
 * Offer every visible tile as a button for keyboard and screen reader use.
 * @param model - Current map state.
 * @param actions - Map commands.
 * @returns Disclosure template.
 */
function browse(model: MapModel, actions: MapActions) {
  return html`<details class="cb-browse" ?hidden=${model.mode !== 'map'}>
    <summary>Browse this folder as a list</summary>
    <div class="cb-list">
      ${(model.mode === 'map' ? model.nodes : []).map(
        (node) =>
          html`<button
            aria-label=${describe(node, model.concern)}
            @click=${() => {
              if (node.folder) actions.go(node.path)
              else actions.select(node.path)
            }}
          >
            <span>${node.name}</span>
            <b>${number(node.lines)} lines · ${number(node.total)}</b>
          </button>`,
      )}
    </div>
  </details>`
}

/**
 * Hold the chart, or explain that the open folder has no files at this period.
 * @param model - Current map state.
 * @returns Chart host and empty-state templates.
 */
function canvas(model: MapModel) {
  const offMap = model.mode !== 'map'
  return html`<div
      class="cb-plot"
      aria-hidden="true"
      ?hidden=${offMap || !model.nodes.length}
    ></div>
    <p class="empty-state" ?hidden=${offMap || model.nodes.length > 0}>
      No files here at this period
    </p>`
}

/**
 * Compose the whole map for one state.
 * @param model - Current map state.
 * @param actions - Map commands.
 * @returns Root template with a persistent chart host.
 */
export function mapTemplate(model: MapModel, actions: MapActions) {
  return html`${transport(model, actions)}${tools(model, actions)}
    <div class="cb-body">
      <div class="cb-main">
        ${canvas(model)}${ranking(model, actions)}${key(model)}
        <small ?hidden=${model.mode !== 'map' || !model.hiddenNodes}
          >Showing the ${number(model.nodes.length)} largest of
          ${number(model.nodes.length + model.hiddenNodes)} entries
          <button class="cb-more" type="button" @click=${actions.more}>
            Show more
          </button></small
        >
      </div>
      ${detail(model, actions)}
    </div>
    ${browse(model, actions)}`
}
