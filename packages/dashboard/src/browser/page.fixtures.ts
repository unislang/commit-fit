/** @file Share the demo report address and in-page readers across the Playwright scenarios. */

import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

/** File URL of the generated offline demo report, resolved from the workspace root. */
export const demo = pathToFileURL(resolve('examples/demo.html')).href

/**
 * Check inside the page that the document needs no horizontal scrolling.
 * Playwright serializes this function, so it reads only page globals.
 * @returns Whether the body is no wider than the viewport.
 */
export const fitsWidth = () => document.body.scrollWidth <= window.innerWidth

/**
 * Read inside the page the text of the chosen cells in each table row.
 * Playwright serializes this function, so it reads only its arguments.
 * @param rows - Table rows in document order.
 * @param cells - CSS selector of the cells to read in each row.
 * @returns Cell text by row.
 */
export const cellText = (rows: readonly Element[], cells: string) =>
  rows.map((row) =>
    Array.from(row.querySelectorAll(cells), (cell) => cell.textContent),
  )
