/** @file Combine local analysis and optional GitHub evidence before evaluating health. */

import { prepareSnapshot, type HistoryStore } from './health-snapshot.js'
import { readFileSync } from 'node:fs'
import {
  evaluateHealth,
  parseSbom,
  type Diagnostic,
} from '@commit-fit/analysis'
import type {
  HealthSettings,
  Check,
  Report,
  SecretComparison,
} from '@commit-fit/domain'

/** A report whose health checks have been evaluated. */
export type AssessedReport = Report & { health: Check[] }

/** Optional snapshot evidence for this repository. Missing inputs leave dependent checks unknown. */
export interface ScanInputs {
  sbom?: { data: unknown; captured: string; source: string } | undefined
  comparison?: SecretComparison | undefined
  diagnostics?: readonly Diagnostic[]
}

type Sbom = { data: unknown; captured: string; source: string }
type Checkpoint = { store: HistoryStore; policy: string }

/**
 * Read a local SPDX document and label it as operator-supplied evidence.
 * @param file - Local SPDX path.
 * @returns Raw SBOM, capture time and source.
 * @throws If the file cannot be read or parsed.
 */
function localSbom(file: string): Sbom {
  return {
    source: 'Local SPDX file',
    captured: new Date().toISOString(),
    data: JSON.parse(
      readFileSync(file, 'utf8').replace(/^\uFEFF/, ''),
    ) as unknown,
  }
}

/**
 * Join a secret comparison to automation evidence that the scan found.
 * @param input - Report to enrich.
 * @param comparison - Remote secret comparison, if collected.
 * @returns A copy of the report, with the comparison when both parts exist.
 */
function withComparison(
  input: Readonly<Report>,
  comparison: SecretComparison | undefined,
): Report {
  if (comparison && input.automation)
    return { ...input, automation: { ...input.automation, comparison } }
  return { ...input }
}

/**
 * Add the parsed dependency inventory when an SBOM is available.
 * @param report - Report to enrich.
 * @param sbom - Local or remote SBOM, if any.
 * @returns The report, with dependencies when an SBOM exists.
 * @throws If the SBOM is invalid.
 */
function withSbom(report: Report, sbom: Sbom | undefined): Report {
  if (!sbom) return report
  return { ...report, sbom: parseSbom(sbom.data, sbom.source, sbom.captured) }
}

/**
 * Stage a health comparison when the caller keeps a checkpoint.
 * @param checkpoint - Checkpoint store and policy identity, if any.
 * @param report - Report with completed checks.
 * @returns The optional change and deferred writer, both absent without a checkpoint.
 * @throws If the current snapshot fails validation.
 */
function stageSnapshot(
  checkpoint: Checkpoint | undefined,
  report: Readonly<Report>,
) {
  if (!checkpoint) return { change: undefined, publish: undefined }
  return prepareSnapshot(checkpoint.store, checkpoint.policy, report)
}

/**
 * Serialize the health manifest and, when present, the raw SBOM.
 * @param report - Report with evaluated health.
 * @param sbom - Local or remote SBOM, if any.
 * @returns File contents by artifact name.
 * @throws If the result cannot be serialized.
 */
function healthArtifacts(report: AssessedReport, sbom: Sbom | undefined) {
  const artifacts: Record<string, string> = {}
  if (sbom) artifacts['sbom.spdx.json'] = JSON.stringify(sbom.data)
  artifacts['manifest.json'] = JSON.stringify(
    {
      schemaVersion: 1,
      repository: report.repo,
      head: report.head,
      generated: report.generated,
      projects: report.projects,
      automation: report.automation,
      health: report.health,
      healthChange: report.healthChange,
      dependencies: report.sbom?.packages.length,
    },
    null,
    2,
  )
  return artifacts
}

/**
 * Evaluate configured checks and prepare an optional checkpoint writer.
 * @param input - Report to enrich.
 * @param policy - Diagnostic rules.
 * @param metadata - Remote inputs and extensions.
 * @param sbomFile - Optional local SPDX path.
 * @param checkpoint - Checkpoint store and policy identity.
 * @returns The enriched report, serialized health artifacts and deferred checkpoint writer.
 * @throws If reading evidence, evaluating rules or serializing the result fails.
 */
export async function attachHealth(
  input: Readonly<Report>,
  policy: HealthSettings,
  metadata?: ScanInputs,
  sbomFile?: string,
  checkpoint?: Checkpoint,
) {
  const { comparison, diagnostics, sbom: remoteSbom } = metadata ?? {}
  const sbom = sbomFile ? localSbom(sbomFile) : remoteSbom
  const hydrated = withSbom(withComparison(input, comparison), sbom)
  const health = await evaluateHealth(hydrated, policy, diagnostics)
  const assessed = { ...hydrated, health }
  const { change, publish } = stageSnapshot(checkpoint, assessed)
  const report: AssessedReport = {
    ...assessed,
    healthChange: change,
  } satisfies Report
  return { report, artifacts: healthArtifacts(report, sbom), publish }
}
