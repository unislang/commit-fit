/** @file Compose the activity controls, scale and inspector with escaped Lit templates. */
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
function choice(label: string, key: string, values: readonly string[]) {
  return html`<label
    >${label}<select data-control=${key}>
      ${values.map((value) => html`<option>${value}</option>`)}
    </select></label
  >`
}

/**
 * Build the map settings without replacing user input when a page changes.
 * @returns A heading with an expandable settings group.
 */
function heading() {
  return html`<div class="row">
    <h2>Activity map</h2>
    <button
      class="map-settings"
      aria-expanded="false"
      aria-controls="map-controls"
    >
      Map settings
    </button>
    <div class="map-controls" id="map-controls">
      ${choice('Group by', 'group', groups)}
      ${choice('Measure', 'metric', measures)}
      ${choice('Color by', 'coloring', ['Normal range', 'Volume'])}
      <button data-reset>Reset map</button>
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
        aria-label="Find a group"
        placeholder="Find a group"
      />
      <div class="inline">
        <button data-earlier>Earlier</button><button data-later>Later</button>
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
        <button data-prev>Previous groups</button
        ><button data-next>Next groups</button>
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
            <button data-pin>Pin to compare</button>
            <button data-zoom>Break down</button>
            <button data-open>Open commits</button>
          </div>
        </div>
      </div>
      <details class="reading-guide">
        <summary>How to read the map</summary>
        <small class="map-note"></small>
        <small class="map-intro" id="map-intro"
          >Choose a row or month. Use arrow keys to move and Enter to
          select.</small
        >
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
    ${['Commits', 'Flagged', 'Lines changed', 'Contributors'].map(
      (label, i) => {
        const value = Number(values[i])
        const diff = value - Number(prior[i])
        return html`<div>
          <dt>${label}</dt>
          <dd>
            ${value.toLocaleString()}${baseline ? html`<span>${diff > 0 ? '+' : ''}${diff.toLocaleString()}</span>` : nothing}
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
  const long = selected.label.length > 90
  render(
    html`<small>Selection${parent ? ` within ${parent}` : ''}</small>
      <h3>${long ? compact(selected.label) : selected.label}</h3>
      ${
        long
          ? html`<details class="map-full">
              <summary>Show full name</summary>
              <code>${selected.label}</code>
            </details>`
          : nothing
      }
      ${selected.context ? html`<p class="map-context">${selected.context}</p>` : nothing}
      ${baseline ? html`<p>Change from ${baseline.label}</p>` : nothing}
      ${figures(selected, baseline)}`,
    root,
  )
}
