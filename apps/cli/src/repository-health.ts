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
  checkpoint?: { store: HistoryStore; policy: string },
) {
  const hydrated: Report = { ...input }
  if (metadata?.comparison && input.automation)
    hydrated.automation = {
      ...input.automation,
      comparison: metadata.comparison,
    }
  const sbom = sbomFile
    ? {
        source: 'Local SPDX file',
        captured: new Date().toISOString(),
        data: JSON.parse(
          readFileSync(sbomFile, 'utf8').replace(/^\uFEFF/, ''),
        ) as unknown,
      }
    : metadata?.sbom
  if (sbom) {
    hydrated.sbom = parseSbom(sbom.data, sbom.source, sbom.captured)
  }
  const health = await evaluateHealth(hydrated, policy, metadata?.diagnostics)
  const snapshot =
    checkpoint &&
    prepareSnapshot(checkpoint.store, checkpoint.policy, {
      ...hydrated,
      health,
    })
  const report: AssessedReport = {
    ...hydrated,
    health,
    healthChange: snapshot?.change,
  } satisfies Report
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
  return { report, artifacts, publish: snapshot?.publish }
}
