/** @file Coordinate analysis, enrichment, publication and exit policy for one repository. */

import { fingerprint } from './fingerprint.js'
import type { HistoryStore } from './health-snapshot.js'
import { attachHealth, type ScanInputs } from './repository-health.js'
import { clean } from '@commit-fit/analysis'
import { resolveReview } from './config.js'
import { resolve } from 'node:path'
import type { ReviewOptions, Settings, Commit } from '@commit-fit/domain'
import { scanHistory } from './scan-history.js'
import { saveBundle, alerts } from './report-store.js'
import { dashboard } from '@commit-fit/dashboard'
import {
  insights,
  views,
  findingsCsv,
  gradeCsv,
  fileEvidenceCsv,
} from '@commit-fit/reporting'
import { attachEvidence } from './evidence.js'
/** Command overrides, evidence locations and optional alert gates for a single scan. */
export interface ScanOptions extends Partial<ReviewOptions> {
  sbomFile?: string
  evidence?: string
  replayReport?: string[]
  limit?: number
  failOn?: string
  failOnHealth?: string
}

/**
 * Disclose unmeasured changes separately from the alert count.
 * @param commits - Published revisions in the scan.
 */
function warnMissingDiffs(commits: readonly Commit[]) {
  const count = commits.filter((c) => c.diffUnavailable).length
  if (count)
    console.warn(
      'Shallow history · ' +
        String(count) +
        (count === 1 ? ' revision' : ' revisions') +
        ' without a diff. Deepen the clone and rescan to include these changes in review gates.',
    )
}

/**
 * Build a report and advance its health checkpoint only after saving the report files.
 * @param repo - Local worktree or bare repository.
 * @param out - Report directory.
 * @param settings - Validated workspace settings.
 * @param opts - Command overrides and evidence sources.
 * @param context - Optional portfolio identity, remote observations and checkpoint store.
 * @returns The published report. A failed finding or health gate sets process.exitCode to 2 after publication.
 * @throws For invalid policy, failed analysis, invalid evidence or output errors.
 */
export async function runScan(
  repo: string,
  out: string,
  settings: Settings,
  opts: ScanOptions,
  context?: {
    member: string
    metadata?: ScanInputs | undefined
    history?: HistoryStore
  },
) {
  const { member, metadata, history } = context ?? {}
  const gates = resolveGates(opts, settings)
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
    'grade.csv': gradeCsv(result.repositoryGrade),
    'findings.csv': findingsCsv(result.review.queue),
    'file-evidence.csv': fileEvidenceCsv(result.panels.impact),
    'knowledge.json': JSON.stringify(report, null, 2),
    'alerts.json': JSON.stringify(issues, null, 2),
    'index.html': html,
  })
  publish?.()
  reportResults(report, result, issues, out, gates)
  return report
}
/**
 * Resolve alert and health thresholds before opening the repository.
 * @param opts - Scan-specific overrides.
 * @param settings - Validated workspace defaults.
 * @returns Effective severity gates.
 * @throws For an unsupported threshold.
 */
function resolveGates(opts: ScanOptions, settings: Settings) {
  for (const level of [opts.failOn, opts.failOnHealth])
    if (level && !['medium', 'high'].includes(level))
      throw Error('Choose medium or high')
  const failOn = opts.failOn ?? settings.failOn
  const failOnHealth = opts.failOnHealth ?? settings.health.failOn
  return { failOn, failOnHealth }
}

/**
 * Display published evidence and set exit code 2 for a triggered policy.
 * @param report - Published history and health observations.
 * @param result - Calculated insights.
 * @param issues - Individual commit findings.
 * @param out - Directory containing the report.
 * @param gates - Independent thresholds for health and findings.
 */
function reportResults(
  report: Awaited<ReturnType<typeof attachHealth>>['report'],
  result: ReturnType<typeof insights>,
  issues: ReturnType<typeof alerts>,
  out: string,
  gates: ReturnType<typeof resolveGates>,
) {
  const { failOn, failOnHealth } = gates
  const { current, policy, movement } = result.repositoryGrade
  console.log(
    [
      'Repository grade',
      current.grade,
      current.confidence + ' confidence',
      String(policy.windowDays) + ' days',
      movement,
    ].join(' · '),
  )
  warnMissingDiffs(report.commits)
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
      (report.commits.length === 1 ? ' commit · ' : ' commits · ') +
      String(issues.length) +
      (issues.length === 1 ? ' alert · ' : ' alerts · ') +
      resolve(out, 'index.html'),
  )
  if (
    failOn &&
    issues.some((f) => failOn === 'medium' || f.severity === 'high')
  )
    process.exitCode = 2
}
