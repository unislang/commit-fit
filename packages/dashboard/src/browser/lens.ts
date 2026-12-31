/** @file Let the reader choose which health concern the story's chart and map follow. */
import { html, render } from 'lit-html'
import { concernKeys, type ConcernKey } from '@commit-fit/reporting'
import { concernCopy } from './concerns.js'

/**
 * Render one pressed-state button per concern.
 * @param root - Host for the chooser.
 * @param active - Concern currently followed.
 * @param choose - Follow another concern.
 */
export function drawLens(
  root: HTMLElement,
  active: ConcernKey,
  choose: (key: ConcernKey) => void,
) {
  render(
    html`<span class="lens-label"
        >Follow one concern through the chart and the map</span
      >
      <div class="lens-keys">
        ${concernKeys.map(
          (key) =>
            html`<button
              data-concern=${key}
              aria-pressed=${String(key === active)}
              @click=${() => {
                choose(key)
              }}
            >
              ${concernCopy[key].label}
            </button>`,
        )}
      </div>`,
    root,
  )
}
