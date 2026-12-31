/** @file Draw a compact, unlabeled trend line that marks its latest value. */
import { html, nothing } from 'lit-html'

const width = 120
const height = 32
const pad = 4

/**
 * Scale observations into the fixed drawing box, oldest on the left.
 * @param values - Chronological observations.
 * @returns Polyline points and the final position, or undefined for fewer than two values.
 */
export function sparkPoints(values: readonly number[]) {
  if (values.length < 2) return undefined
  const low = Math.min(...values)
  const range = Math.max(...values) - low
  const step = (width - 2 * pad) / (values.length - 1)
  const points = values.map((value, index) => {
    const share = range ? (value - low) / range : 0.5
    return {
      x: pad + index * step,
      y: height - pad - share * (height - 2 * pad),
    }
  })
  return {
    line: points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`),
    last: points.reduce((_, point) => point),
  }
}

/**
 * Render the trend as decoration beside a number that already states the value.
 * @param values - Chronological observations.
 * @returns An inline SVG, or nothing when there is no trend to show.
 */
export function sparkline(values: readonly number[]) {
  const shape = sparkPoints(values)
  if (!shape) return nothing
  return html`<svg
    class="spark"
    viewBox="0 0 ${width} ${height}"
    aria-hidden="true"
    focusable="false"
  >
    <polyline points=${shape.line.join(' ')} />
    <circle cx=${shape.last.x.toFixed(1)} cy=${shape.last.y.toFixed(1)} r="3" />
  </svg>`
}
