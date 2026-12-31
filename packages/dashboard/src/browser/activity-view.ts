/** @file Compose the activity controls, scale and inspector with escaped Lit templates. */
import { text, number } from './locale.js'
import type { MessageKey } from '@commit-fit/i18n'
import { html, nothing, render } from 'lit-html'
import { styleMap } from 'lit-html/directives/style-map.js'
import { groups, measures, totals, type Selection } from './activity-map.js'
import { scale } from './activity-context.js'
import { compact } from './hotspots.js'

/**
 * Bind a choice to its visible label.
 * @param label - Name announced for the select element.
 * @param key - Control identifier within a map.
 * @param values - Supported choices in display order.
 * @returns A labeled selector with safe option text.
 */
function choice(label: string, key: string, values: readonly MessageKey[]) {
  return html`<label
    >${label}<select data-control=${key}>
      ${values.map((value) => html`<option value=${value}>${text(value)}</option>`)}
    </select></label
  >`
}

/**
 * Build the map settings without replacing user input when a page changes.
 * @returns A heading with an expandable settings group.
 */
function heading() {
  return html`<div class="row">
    <h2>${text('activity')}</h2>
    <button
      class="map-settings"
      aria-expanded="false"
      aria-controls="map-controls"
    >
      ${text('settings')}
    </button>
    <div class="map-controls" id="map-controls">
      ${choice(text('groupBy'), 'group', groups)}
      ${choice(text('measure'), 'metric', measures)}
      ${choice(text('colorBy'), 'coloring', ['Normal range', 'Volume'])}
      <button data-reset>${text('reset')}</button>
    </div>
  </div>`
}

/**
 * Pair color swatches with text and distinct marks for every activity band.
 * @returns A visible legend independent of color recognition.
 */
function legend() {
  return html`<div class="map-legend">
    ${Object.values(scale).map(
      (color) =>
        html`<span>
          <i
            aria-hidden="true"
            style=${styleMap({ background: color.fill, color: color === scale.spike ? 'white' : undefined })}
            >${color.mark}</i
          >${color.label}</span
        >`,
    )}
  </div>`
}

/**
 * Keep the canvas decorative and expose the same measurements through a native table.
 * @returns A persistent map surface with a focusable grid and pagination controls.
 */
function surface() {
  return html`<div class="map-surface">
    <div class="row map-tools">
      <input
        type="search"
        aria-label=${text('findGroup')}
        placeholder=${text('findGroup')}
      />
      <div class="inline">
        <button data-earlier>${text('earlier')}</button
        ><button data-later>${text('later')}</button>
      </div>
    </div>
    ${legend()}
    <div class="map-stage">
      <canvas aria-hidden="true"></canvas>
      <table role="grid" aria-describedby="map-intro"></table>
    </div>
    <div class="row map-footer">
      <small role="status"></small>
      <div class="inline">
        <button data-prev>${text('previousGroups')}</button
        ><button data-next>${text('nextGroups')}</button>
      </div>
    </div>
  </div>`
}

/**
 * Mount stable controls and resolve a typed handle for each interactive region.
 * @returns Element references used by the map controller.
 * @throws If the template is missing a required control.
 */
export function activityView() {
  const panel = document.createElement('article')
  panel.className = 'explorer'
  render(
    html`${heading()}
      <div class="map-frame">
        ${surface()}
        <div class="inspector">
          <div role="status"></div>
          <div class="map-actions">
            <button data-pin>${text('pin')}</button>
            <button data-zoom>${text('breakdown')}</button>
            <button data-open>${text('openCommits')}</button>
          </div>
        </div>
      </div>
      <details class="reading-guide">
        <summary>${text('mapHelp')}</summary>
        <small class="map-note"></small>
        <small class="map-intro" id="map-intro">${text('instructions')}</small>
      </details>`,
    panel,
  )
  return bindings(panel)
}

/**
 * Bind typed control lookups to the local activity surface.
 * @param panel - Template instance to search.
 * @returns A strict local element lookup.
 */
function controlLookup(panel: HTMLElement) {
  return <T extends HTMLElement>(type: new () => T, selector: string): T => {
    const element = panel.querySelector<T>(selector)
    if (!(element instanceof type))
      throw Error(`Missing activity control ${selector}`)
    return element
  }
}

/**
 * Resolve the controls in one explorer without matching another instance.
 * @param panel - Mounted activity template.
 * @returns Grouped handles for updating controls, data and status.
 * @throws When a required template element is missing.
 */
export function bindings(panel: HTMLElement) {
  const get = controlLookup(panel)
  return {
    panel,
    settings: get(HTMLButtonElement, '.map-settings'),
    controls: get(HTMLElement, '#map-controls'),
    group: get(HTMLSelectElement, '[data-control=group]'),
    metric: get(HTMLSelectElement, '[data-control=metric]'),
    coloring: get(HTMLSelectElement, '[data-control=coloring]'),
    clear: get(HTMLButtonElement, '[data-reset]'),
    surface: get(HTMLElement, '.map-surface'),
    search: get(HTMLInputElement, 'input'),
    monthBar: get(HTMLElement, '.map-tools .inline'),
    earlier: get(HTMLButtonElement, '[data-earlier]'),
    later: get(HTMLButtonElement, '[data-later]'),
    legend: get(HTMLElement, '.map-legend'),
    stage: get(HTMLElement, '.map-stage'),
    canvas: get(HTMLCanvasElement, 'canvas'),
    table: get(HTMLTableElement, 'table'),
    footer: get(HTMLElement, '.map-footer'),
    status: get(HTMLElement, '.map-footer small'),
    navigation: get(HTMLElement, '.map-footer .inline'),
    prev: get(HTMLButtonElement, '[data-prev]'),
    next: get(HTMLButtonElement, '[data-next]'),
    aside: get(HTMLElement, '.inspector'),
    info: get(HTMLElement, '.inspector [role=status]'),
    pin: get(HTMLButtonElement, '[data-pin]'),
    zoom: get(HTMLButtonElement, '[data-zoom]'),
    go: get(HTMLButtonElement, '[data-open]'),
    help: get(HTMLElement, 'details'),
    explain: get(HTMLElement, '.map-note'),
  }
}

/**
 * Pair exact counts with signed differences from a pinned selection.
 * @param selection - Focused group or month.
 * @param baseline - Previously pinned selection.
 * @returns A description list with comparable measurements.
 */
function figures(selection: Selection, baseline?: Selection) {
  const values = totals(selection.rows)
  const prior = totals(baseline?.rows ?? [])
  return html`<dl>
    ${(['Commits', 'Flagged', 'Lines changed', 'Contributors'] as const).map(
      (label, i) => {
        const value = Number(values[i])
        const diff = value - Number(prior[i])
        return html`<div>
          <dt>${text(label)}</dt>
          <dd>
            ${number(value)}${baseline ? html`<span>${diff > 0 ? '+' : ''}${number(diff)}</span>` : nothing}
          </dd>
        </div>`
      },
    )}
  </dl>`
}

/**
 * Update the focused selection in place with optional comparison and drill-down context.
 * @param root - Live inspector region.
 * @param selected - Focused group or time interval.
 * @param baseline - Pinned comparison, if any.
 * @param parent - Parent group while viewing a breakdown.
 */
export function inspection(
  root: HTMLElement,
  selected: Selection,
  baseline?: Selection,
  parent?: string,
) {
  render(
    html`<small
        >${parent ? text('within', { parent }) : text('selection')}</small
      >
      ${title(selected.label)}
      ${selected.context ? html`<p class="map-context">${selected.context}</p>` : nothing}
      ${origin(baseline)} ${figures(selected, baseline)}`,
    root,
  )
}

/**
 * Head the inspector with the label, shortening long names behind a disclosure.
 * @param label - Exact name of the focused selection.
 * @returns A heading, followed by the full name when it was shortened.
 */
function title(label: string) {
  if (label.length <= 90) return html`<h3>${label}</h3>`
  return html`<h3>${compact(label)}</h3>
    <details class="map-full">
      <summary>${text('fullName')}</summary>
      <code>${label}</code>
    </details>`
}

/**
 * Name the pinned comparison when one is active.
 * @param baseline - Pinned comparison, if any.
 * @returns A sentence naming the baseline, or nothing.
 */
function origin(baseline: Selection | undefined) {
  if (!baseline) return nothing
  return html`<p>${text('from', { label: baseline.label })}</p>`
}
