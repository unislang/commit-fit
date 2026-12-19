/** @file Embed repository or portfolio data in a self-contained dashboard. */

import { readFileSync } from 'node:fs'
import { encodeSnapshot } from './history.js'
import type { Report, Portfolio } from '@commit-fit/domain'

/**
 * Serialize the report safely for the template’s data element.
 * @param report - Repository or portfolio report.
 * @returns Complete standalone HTML.
 * @throws If the built template cannot be read or data cannot be serialized.
 */
export function dashboard(report: Report | Portfolio) {
  const template = readFileSync(
    new URL('../dist/dashboard.html', import.meta.url),
    'utf8',
  )
  const data = encodeSnapshot(report)
  return template.replace('__REPORT_JSON__', () => data)
}
