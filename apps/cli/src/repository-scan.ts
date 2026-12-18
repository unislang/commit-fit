/** @file Coordinate analysis, enrichment, publication and exit policy for one repository. */

import { fingerprint } from './fingerprint.js'
import type { HistoryStore } from './health-snapshot.js'
import { attachHealth, type ScanInputs } from './repository-health.js'
import { clean } from '@commit-fit/analysis'
import { resolveReview } from './config.js'
import { resolve } from 'node:path'
import type { ReviewOptions, Settings } from '@commit-fit/domain'
import { scanHistory } from './scan-history.js'
import { saveBundle, alerts } from './report-store.js'
import { dashboard } from '@commit-fit/dashboard'
import { insights, views } from '@commit-fit/reporting'
import { attachEvidence } from './evidence.js'
export interface ScanOptions extends Partial<ReviewOptions> {
  sbomFile?: string
  evidence?: string
  replayReport?: string[]
  limit?: number
  failOn?: string
  failOnHealth?: string
}

/**
 * Build a report and advance its health checkpoint only after saving the report files.
 * @param repo - Local worktree or bare repository.
 * @param out - Report directory.
 * @param settings - Validated workspace settings.
 * @param opts - Command overrides and evidence sources.
 * @param member - Portfolio display name.
 * @param metadata - Optional remote observations.
 * @param history - Checkpoint identity for a portfolio member.
 * @returns The published report.
 * @throws For invalid policy, failed analysis, invalid evidence or output errors.
 */
export async function runScan(
  repo: string,
  out: string,
  settings: Settings,
  opts: ScanOptions,
  member?: string,
  metadata?: ScanInputs,
  history?: HistoryStore,
) {
  for (const level of [opts.failOn, opts.failOnHealth])
    if (level && !['medium', 'high'].includes(level))
      throw Error('Choose medium or high')
  const failOn = opts.failOn ?? settings.failOn
  const failOnHealth = opts.failOnHealth ?? settings.health.failOn
  const review = resolveReview(settings, opts)
  const limit = opts.limit ?? settings.limit
  const store = history ?? {
    directory: resolve(out, 'health-state'),
    identity: fingerprint(resolve(repo)),
  }
  const scanned = await scanHistory(
    repo,
    {
      ...review,
      identity: store.identity,
      limit,
      settings,
    },
    (done, total, id) => {
      console.error(String(done) + '/' + String(total), id.slice(0, 9))
    },
  )
  const enriched = attachEvidence(
    member ? { ...scanned, portfolioMember: true, repo: member } : scanned,
    opts,
  )
  if (scanned.reuse)
    console.error(
      'Reuse · ' +
        String(scanned.reuse.commits) +
        ' commits · ' +
        String(scanned.reuse.reviews) +
        ' model results · ' +
        String(scanned.reuse.requests) +
        ' new reviews',
    )
  const policy = fingerprint([
    1,
    settings.analysis,
    settings.health.rules,
    settings.github.workflowFiles,
    settings.github.dependabotFiles,
    review,
    limit,
    store.branch,
    Boolean(opts.sbomFile || metadata?.sbom),
    Boolean(metadata?.comparison),
    metadata?.diagnostics?.map((d) => d.id),
    ...(settings.cache ? [settings.cache.revision] : []),
  ])
  const { report, artifacts, publish } = await attachHealth(
    enriched,
    settings.health,
    metadata,
    opts.sbomFile,
    { store, policy },
  )
  const html = dashboard(report)
  const result = insights(report)
  const insightData = JSON.stringify(
    {
      reuse: report.reuse,
      health: report.health,
      healthChange: report.healthChange,
      automation: report.automation,
      sbom: report.sbom,
      views: [...views, ...(report.reporting?.views ?? [])],
      ...result,
    },
    null,
    2,
  )
  const issues = alerts(report.commits)
  saveBundle(out, {
    ...artifacts,
    'insights.json': insightData,
    'knowledge.json': JSON.stringify(report, null, 2),
    'alerts.json': JSON.stringify(issues, null, 2),
    'index.html': html,
  })
  publish?.()
  const reviews = report.health.filter((check) => check.status === 'review')
  for (const check of reviews)
    console.error(
      clean(
        'Health · ' +
          check.severity +
          ' · ' +
          check.title +
          ' · ' +
          check.action,
      ),
    )
  if (
    failOnHealth &&
    reviews.some(
      (check) => failOnHealth === 'medium' || check.severity === 'high',
    )
  )
    process.exitCode = 2
  for (const f of result.review.queue.slice(0, 10))
    console.error(
      clean(
        [f.priority, f.id.slice(0, 9), f.rule, f.detail, f.reason].join(' '),
      ),
    )
  console.log(
    String(report.commits.length) +
      ' commits · ' +
      String(issues.length) +
      ' alerts · ' +
      resolve(out, 'index.html'),
  )
  if (
    failOn &&
    issues.some((f) => failOn === 'medium' || f.severity === 'high')
  )
    process.exitCode = 2

  return report
}
