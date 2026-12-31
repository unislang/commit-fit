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
 * Load external evidence whose every item names a scanned commit.
 * @param file - Optional evidence path.
 * @param ids - Commits in the scan.
 * @returns Validated evidence, empty without a file.
 * @throws If the file is invalid or references a commit outside the scan.
 */
function loadEvidence(file: string | undefined, ids: ReadonlySet<string>) {
  const evidence = file ? evidenceSchema.parse(read(file)) : []
  const stray = evidence.find((item) => !ids.has(item.commit))
  if (stray)
    throw Error(
      'Evidence references a commit outside the scan: ' + stray.commit,
    )
  return evidence
}

/**
 * Load replay reports whose every task shares a commit with the scan.
 * @param files - Replay report paths.
 * @param ids - Commits in the scan.
 * @returns Validated experiments.
 * @throws If a file is invalid or a task does not overlap the scan.
 */
function loadExperiments(files: readonly string[], ids: ReadonlySet<string>) {
  const experiments = files.map((file) => experimentSchema.parse(read(file)))
  const orphan = experiments
    .flatMap((experiment) => experiment.results)
    .find((task) => !task.commits.some((id) => ids.has(id)))
  if (orphan)
    throw Error('Replay task does not overlap this scan: ' + orphan.id)
  return experiments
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
  const evidence = loadEvidence(options.evidence, ids)
  const experiments = loadExperiments(options.replayReport ?? [], ids)
  return { ...report, evidence, experiments }
}
