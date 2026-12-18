/** @file Validate links between external evidence and scanned commits. */

import { readFileSync } from 'node:fs'
import {
  evidenceSchema,
  experimentSchema,
  type Report,
} from '@commit-fit/domain'

/**
 * Decode JSON with an optional UTF-8 byte order mark.
 * @param file - Path supplied by the operator.
 * @returns Unvalidated JSON data.
 * @throws On file access or syntax errors.
 */
function read(file: string): unknown {
  return JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
}

/**
 * Join evidence and replay tasks without modifying the input report.
 * @param report - Completed history analysis.
 * @param options - Evidence and replay report paths.
 * @returns A report with validated attachments.
 * @throws If files are invalid or reference commits outside the scan.
 */
export function attachEvidence(
  report: Readonly<Report>,
  options: { evidence?: string; replayReport?: string[] },
) {
  const ids = new Set(report.commits.map((c) => c.id))
  const evidence = options.evidence
    ? evidenceSchema.parse(read(options.evidence))
    : []
  const experiments = (options.replayReport ?? []).map((file) =>
    experimentSchema.parse(read(file)),
  )
  for (const item of evidence)
    if (!ids.has(item.commit))
      throw Error(
        'Evidence references a commit outside the scan: ' + item.commit,
      )
  for (const experiment of experiments)
    for (const task of experiment.results)
      if (!task.commits.some((id) => ids.has(id)))
        throw Error('Replay task does not overlap this scan: ' + task.id)
  return { ...report, evidence, experiments }
}
