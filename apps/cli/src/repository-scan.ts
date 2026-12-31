/** @file Coordinate analysis, enrichment, publication and exit policy for one repository. */

import { checkSchema, type Reuse } from '@commit-fit/domain'
import { fingerprint } from './fingerprint.js'
import type { HistoryStore } from './health-snapshot.js'
import {
  attachHealth,
  type AssessedReport,
  type ScanInputs,
} from './repository-health.js'
import { logger, LogLevel } from './logger.js'
import { output } from './output.js'
import { count, ratio, row, words } from './presentation.js'
import { resolveReview } from './config.js'
import { resolve } from 'node:path'
import type {
  Check,
  ReviewOptions,
  Settings,
  Commit,
  Report,
} from '@commit-fit/domain'
import { scanHistory } from './scan-history.js'
import { saveBundle, alerts } from './report-store.js'
import { dashboard } from '@commit-fit/dashboard'
import {
  insights,
  views,
  findingsCsv,
  gradeCsv,
  fileEvidenceCsv,
  type RepositoryGrade,
} from '@commit-fit/reporting'
import { attachEvidence } from './evidence.js'

const HealthStatus = checkSchema.shape.status.enum
const Severity = checkSchema.shape.severity.enum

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
  const missing = commits.reduce(
    (sum, commit) => sum + Number(Boolean(commit.diffUnavailable)),
    0,
  )
  if (missing)
    logger.log(
      LogLevel.Warn,
      row(
        'Shallow history',
        words(
          count(missing, 'revision'),
          'without a diff. Deepen the clone and rescan to include these changes in review gates.',
        ),
      ),
      { command: 'scan' },
    )
}

/**
 * Report scan progress without adding diagnostics to the result stream.
 * @param completed - Revisions processed so far.
 * @param total - Number of selected revisions.
 * @param commit - Current revision ID.
 */
function progress(completed: number, total: number, commit: string) {
  logger.log(
    LogLevel.Info,
    words(ratio(completed, total), commit.slice(0, 9)),
    {
      command: 'scan',
      completed,
      total,
      commit,
    },
  )
}

/**
 * Summarize cached work independently of the number of commits visited.
 * @param reuse - Optional cache counters from this scan.
 */
function reportReuse(reuse: Reuse | undefined) {
  if (!reuse) return
  logger.log(
    LogLevel.Info,
    row(
      'Reuse',
      count(reuse.commits, 'commit'),
      count(reuse.reviews, 'model result'),
      count(reuse.requests, 'new review'),
    ),
    { command: 'scan' },
  )
}

type ScanContext = {
  member: string
  metadata?: ScanInputs | undefined
  history?: HistoryStore
}
type ScanPolicy = {
  review: ReturnType<typeof resolveReview>
  limit: number | undefined
  store: HistoryStore
  metadata: ScanInputs | undefined
}

/**
 * Describe which optional evidence can change the outcome of health checks.
 * @param opts - Evidence specified on the command line.
 * @param metadata - Remote observations and extension diagnostics.
 * @returns Presence of an SBOM and a secret comparison, then diagnostic IDs.
 */
function availableEvidence(opts: ScanOptions, metadata: ScanInputs) {
  return [
    Boolean(opts.sbomFile || metadata.sbom),
    Boolean(metadata.comparison),
    metadata.diagnostics?.map((d) => d.id),
  ]
}

/**
 * Fingerprint the analysis settings and available evidence for health comparisons.
 * @param settings - Validated workspace settings.
 * @param opts - Evidence specified on the command line.
 * @param policy - Effective scope and policy for the current scan.
 * @returns A stable identity for comparable snapshots.
 */
function policyKey(settings: Settings, opts: ScanOptions, policy: ScanPolicy) {
  const { review, limit, store, metadata } = policy
  return fingerprint([
    1,
    settings.analysis,
    settings.health.rules,
    settings.github.workflowFiles,
    settings.github.dependabotFiles,
    review,
    limit,
    store.branch,
    ...availableEvidence(opts, metadata ?? {}),
    ...(settings.cache ? [settings.cache.revision] : []),
  ])
}

/**
 * Use the portfolio's checkpoint store, or keep a standalone scan's checkpoint
 * inside its own report directory.
 * @param repo - Local worktree or bare repository.
 * @param out - Report directory.
 * @param history - Checkpoint store supplied by a portfolio run, if any.
 * @returns Checkpoint location and identity.
 */
function historyStore(
  repo: string,
  out: string,
  history: HistoryStore | undefined,
): HistoryStore {
  return (
    history ?? {
      directory: resolve(out, 'health-state'),
      identity: fingerprint(resolve(repo)),
    }
  )
}

/**
 * Label a report with its portfolio name instead of its temporary clone path.
 * @param scanned - Completed history analysis.
 * @param member - Portfolio repository name, absent for a standalone scan.
 * @returns The report, renamed when it belongs to a portfolio.
 */
function asMember(scanned: Report, member: string | undefined): Report {
  return member ? { ...scanned, portfolioMember: true, repo: member } : scanned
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
  context?: ScanContext,
) {
  const { member, metadata, history } = context ?? {}
  const gates = resolveGates(opts, settings)
  const review = resolveReview(settings, opts)
  const limit = opts.limit ?? settings.limit
  const store = historyStore(repo, out, history)
  const scope = { ...review, identity: store.identity, limit, settings }
  const scanned = await scanHistory(repo, scope, progress)
  const enriched = attachEvidence(asMember(scanned, member), opts)
  reportReuse(scanned.reuse)
  const policy = policyKey(settings, opts, { review, limit, store, metadata })
  const bundle = await attachHealth(
    enriched,
    settings.health,
    metadata,
    opts.sbomFile,
    { store, policy },
  )
  return publishResults(bundle, out, gates)
}

/**
 * Save every artifact before advancing the checkpoint and applying the exit policy.
 * @param bundle - Analyzed report, health artifacts and deferred checkpoint.
 * @param out - Publication directory.
 * @param gates - Severity thresholds for this invocation.
 * @returns The published report.
 * @throws If generation, publication or checkpoint persistence fails.
 */
function publishResults(
  bundle: Awaited<ReturnType<typeof attachHealth>>,
  out: string,
  gates: ReturnType<typeof resolveGates>,
) {
  const { report, artifacts, publish } = bundle
  const html = dashboard(report)
  const result = insights(report)
  const issues = alerts(report.commits)
  saveBundle(out, {
    ...artifacts,
    'insights.json': serializeInsights(report, result),
    'grade.csv': gradeCsv(result.repositoryGrade),
    'findings.csv': findingsCsv(result.review.queue),
    'file-evidence.csv': fileEvidenceCsv(result.panels.impact),
    'knowledge.json': JSON.stringify(report, null, 2),
    'alerts.json': JSON.stringify(issues, null, 2),
    'index.html': html,
  })
  publish?.()
  printSummary(
    result.repositoryGrade,
    report.commits.length,
    issues.length,
    out,
  )
  reportResults(report, result, issues, gates)
  logger.log(LogLevel.Debug, 'Scan report published', {
    command: 'scan',
    commits: report.commits.length,
    alerts: issues.length,
  })
  return report
}
/**
 * Include report metadata alongside derived insights in the machine-readable export.
 * @param report - Enriched repository evidence.
 * @param result - Insights calculated for that same evidence.
 * @returns The indented JSON document.
 */
function serializeInsights(
  report: Report,
  result: ReturnType<typeof insights>,
) {
  return JSON.stringify(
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
}

/**
 * Accept an absent threshold or a supported severity.
 * @param level - Threshold from the command line, if any.
 * @throws For an unsupported threshold.
 */
function requireSeverity(level: string | undefined) {
  if (level && !checkSchema.shape.severity.safeParse(level).success)
    throw Error('Choose medium or high')
}

/**
 * Resolve alert and health thresholds before opening the repository.
 * @param opts - Scan-specific overrides.
 * @param settings - Validated workspace defaults.
 * @returns Effective severity gates.
 * @throws For an unsupported threshold.
 */
function resolveGates(opts: ScanOptions, settings: Settings) {
  requireSeverity(opts.failOn)
  requireSeverity(opts.failOnHealth)
  const failOn = opts.failOn ?? settings.failOn
  const failOnHealth = opts.failOnHealth ?? settings.health.failOn
  return { failOn, failOnHealth }
}

/**
 * Present the grade and report location on stdout.
 * @param grade - Grade and confidence for the current reporting window.
 * @param commits - Number of published revisions.
 * @param issues - Total alerts across those revisions.
 * @param out - Publication directory.
 */
function printSummary(
  grade: RepositoryGrade,
  commits: number,
  issues: number,
  out: string,
) {
  const { current, policy, movement } = grade
  output.write(
    row(
      'Repository grade',
      current.grade,
      words(current.confidence, 'confidence'),
      count(policy.windowDays, 'day'),
      movement,
    ),
  )
  output.write(
    row(
      count(commits, 'commit'),
      count(issues, 'alert'),
      resolve(out, 'index.html'),
    ),
  )
}

/**
 * Evaluate the same severity policy for health checks and commit findings.
 * @param threshold - Minimum severity, or undefined for a disabled gate.
 * @param observations - Review items in the selected scope.
 * @returns Whether an item reaches the chosen severity.
 */
function triggersGate(
  threshold: string | undefined,
  observations: readonly { severity: string }[],
) {
  return (
    Boolean(threshold) &&
    observations.some(
      (item) =>
        threshold === Severity.medium || item.severity === Severity.high,
    )
  )
}

/**
 * Log every health check that needs review.
 * @param reviews - Health checks with review status.
 */
function warnHealth(reviews: readonly Check[]) {
  for (const check of reviews)
    logger.log(
      LogLevel.Warn,
      row('Health', check.severity, check.title, check.action),
      { command: 'scan' },
    )
}

/**
 * Log the ten highest-priority findings of the review queue.
 * @param result - Calculated insights.
 */
function warnFindings(result: ReturnType<typeof insights>) {
  for (const f of result.review.queue.slice(0, 10))
    logger.log(
      LogLevel.Warn,
      words(f.priority, f.id.slice(0, 9), f.rule, f.detail, f.reason),
      { command: 'scan', commit: f.id },
    )
}

/**
 * Display published evidence and set exit code 2 for a triggered policy.
 * @param report - Published history and health observations.
 * @param result - Calculated insights.
 * @param issues - Individual commit findings.
 * @param gates - Independent thresholds for health and findings.
 */
function reportResults(
  report: AssessedReport,
  result: ReturnType<typeof insights>,
  issues: ReturnType<typeof alerts>,
  gates: ReturnType<typeof resolveGates>,
) {
  const { failOn, failOnHealth } = gates
  warnMissingDiffs(report.commits)
  const reviews = report.health.filter(
    (check) => check.status === HealthStatus.review,
  )
  warnHealth(reviews)
  warnFindings(result)
  if (triggersGate(failOnHealth, reviews) || triggersGate(failOn, issues))
    process.exitCode = 2
}
