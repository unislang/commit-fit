/** @file Paint a visual layer aligned with the keyboard-accessible heatmap cells. */

// Native buttons carry the data and hit targets. Paint the heatmap at their exact layout coordinates.
import { heat as palette } from './palette.js'
export { palette }
/**
 * Quantize activity intensity to the available color scale.
 * @param value - Cell magnitude.
 * @param max - Scale maximum.
 * @returns Palette index for the cell.
 */
export function shade(value: number, max: number) {
  const intensity = Math.sqrt(value / Math.max(max, 1))
  return Math.min(palette.length - 1, Math.floor(intensity * palette.length))
}
/**
 * Obtain a drawing context only for a canvas that occupies space.
 * @param canvas - Canvas surface.
 * @param bounds - Measured layout box of the canvas.
 * @returns A 2D context, or nothing when the canvas is collapsed or unsupported.
 */
function surface(canvas: HTMLCanvasElement, bounds: DOMRect) {
  if (!bounds.width || !bounds.height) return null
  return canvas.getContext('2d')
}
/**
 * Draw the visible heatmap using the layout of the underlying controls.
 * @param canvas - Canvas surface.
 * @param cells - Positioned cell elements.
 */
export function paint(canvas: HTMLCanvasElement, cells: HTMLElement[]) {
  const bounds = canvas.getBoundingClientRect()
  canvas.classList.remove('painted')
  const context = surface(canvas, bounds)
  if (!context) return
  const scale = window.devicePixelRatio
  canvas.width = Math.round(bounds.width * scale)
  canvas.height = Math.round(bounds.height * scale)
  context.scale(scale, scale)
  for (const cell of cells) {
    const rect = cell.getBoundingClientRect()
    const x = rect.left - bounds.left,
      y = rect.top - bounds.top
    context.fillStyle = cell.style.getPropertyValue('--fill')
    context.beginPath()
    context.roundRect(x, y, rect.width, rect.height, 5)
    context.fill()
  }
  canvas.classList.add('painted')
}
