/** @file Stream local Git history through analysis, optional model review and aggregation. */

import { withDatabase } from './cache/database.js'
import { results, type Results } from './cache/results.js'
import { fingerprint } from './fingerprint.js'
import { basename, resolve } from 'node:path'
import { repository } from '@commit-fit/git'
import {
  analyze,
  measureComplexity,
  patchReader,
  baseline,
  compile,
  inventory,
  automationInventory,
  type GrammarSnapshot,
} from '@commit-fit/analysis'
import { loadGrammars } from './grammars.js'
import {
  defaults,
  inferenceDefaults,
  summarizeActivity,
  type Settings,
  type ReviewOptions,
  type Commit,
  type Report,
  type Patch,
  type Review,
  type CacheSettings,
} from '@commit-fit/domain'
type ScanOptions = ReviewOptions & {
  limit?: number | undefined
  settings?: Settings
  identity?: string
}
type Progress = (done: number, total: number, id: string) => void

/**
 * Tell whether a cache policy stores any kind of result.
 * @param cache - Optional local storage policy.
 * @returns Whether analysis or review reuse is enabled.
 */
function reuses(cache: CacheSettings | undefined): cache is CacheSettings {
  return cache !== undefined && (cache.analysis || cache.reviews)
}

/**
 * Walk parent-first history and send only eligible bounded patches for review.
 * @param repoPath - Local repository path.
 * @param opts - Inference profile and analysis limits.
 * @param progress - Progress observer receiving completed count, total and commit ID.
 * @returns Repository report for the selected history.
 * @throws If Git, analysis, model validation or the observer fails.
 */
export async function scanHistory(
  repoPath: string,
  opts: ScanOptions,
  progress: Progress,
): Promise<Report> {
  const settings = opts.settings ?? defaults
  const repo = repository(repoPath, settings.git)
  const grammars = await loadGrammars(settings.analysis.complexity)
  const input = { repoPath, repo, settings, opts, progress, grammars }
  const cache = settings.cache
  if (!reuses(cache)) return collect(input)
  // v2: type changes no longer shift line ranges onto later files.
  const policy = fingerprint(['file-roles-v2', settings.analysis, settings.git])
  return withDatabase(cache, 'results', (db) =>
    collect(
      input,
      results(
        db,
        repo.shallow() ? { ...cache, analysis: false } : cache,
        opts.identity ?? fingerprint(resolve(repoPath)),
        opts,
        policy,
      ),
    ),
  )
}

type Reviewer = (patch: Patch) => Promise<Review>
type RevisionContext = {
  repo: ReturnType<typeof repository>
  settings: Settings
  opts: ScanOptions
  review: Reviewer | null
  enrich: ReturnType<typeof inventory>
  scanned: ReadonlySet<string>
  store: Results | undefined
  grammars: GrammarSnapshot | undefined
}

/**
 * Publish a revision whose diff lies beyond a shallow history boundary.
 * @param input - Revision metadata without a diff.
 * @param settings - Validated analysis policy.
 * @returns The revision with an explanation instead of findings.
 */
function unmeasured(input: Patch, settings: Settings): Commit {
  return {
    ...analyze(input, null, settings.analysis),
    links: [],
    findings: [],
    summary:
      'Diff unavailable at a shallow history boundary. Deepen the clone to measure this change.',
  }
}

/**
 * Retain diff text only when a model will read it.
 * @param context - Scan-local review adapter and inference limits.
 * @returns Maximum diff characters to keep, zero for an offline scan.
 */
function diffBudget(context: RevisionContext) {
  if (!context.review) return 0
  return context.opts.maxDiffChars ?? inferenceDefaults.maxDiffChars
}

/**
 * Review a nonempty patch of a commit that is not a merge.
 * @param review - Model review, or null for an offline scan.
 * @param source - Revision with its bounded diff.
 * @returns The model review, or null when the patch is not eligible.
 * @throws If model review or review persistence fails.
 */
async function requestReview(review: Reviewer | null, source: Patch) {
  if (!review || !reviewable(source)) return null
  return review(source)
}

/**
 * Limit model review to changes that have a diff against a single parent.
 * @param source - Revision with its bounded diff.
 * @returns Whether the patch is eligible for review.
 */
function reviewable(source: Patch) {
  return Boolean(source.diff) && source.parents.length < 2
}

/**
 * Measure one uncached revision against its parent and verified source images.
 * @param id - Git revision to inspect.
 * @param context - Scan-local adapters, limits and reachable revisions.
 * @returns Enriched revision with review and complexity evidence.
 * @throws If Git, model review, source analysis or review persistence fails.
 */
async function measureRevision(
  id: string,
  context: RevisionContext,
): Promise<Commit> {
  const { repo, review, opts, settings, enrich, scanned } = context
  const input = repo.inspect(id, false)
  if (input.diffUnavailable) return unmeasured(input, settings)
  const reader = patchReader(input.files, diffBudget(context))
  await repo.streamDiff(input, reader.accept)
  const patch = reader.result()
  const source = { ...input, diff: patch.diff }
  const ai = await requestReview(review, source)
  /**
   * Load only bounded before and after images for syntax and complexity measurements.
   * @param paths - Ordered paths in a source batch.
   * @returns Available file pairs by path.
   * @throws If Git cannot supply a valid batch.
   */
  const readSources = (paths: string[]) =>
    repo.sources(input, paths, settings.analysis.complexity.maxBytes)
  const c = analyze(source, ai, settings.analysis, opts.maxDiffChars, {
    scanned: patch,
    load: readSources,
  })
  return measureComplexity(
    enrich(c, input.message, scanned).commit,
    readSources,
    settings.analysis.complexity,
    context.grammars,
  )
}

type CollectInput = Pick<
  RevisionContext,
  'repo' | 'settings' | 'opts' | 'grammars'
> & {
  repoPath: string
  progress: Progress
}

/**
 * Load the model reviewer for an inference profile and route it through the store.
 * @param opts - Selected inference profile.
 * @param store - Optional repository-scoped result store.
 * @returns A review operation that reuses stored results, or null when offline.
 * @throws If the inference package or the profile cannot be loaded.
 */
async function reviewerFor(
  opts: ScanOptions,
  store: Results | undefined,
): Promise<Reviewer | null> {
  if (opts.provider === 'offline') return null
  const generate = (await import('@commit-fit/ai')).reviewer(opts)
  return store ? (patch) => store.review(patch, generate) : generate
}

/**
 * Restore a checkpointed measurement or measure and checkpoint the revision.
 * @param id - Git revision to load or inspect.
 * @param context - Scan-local adapters, limits and reachable revisions.
 * @returns The revision's measurement.
 * @throws If Git, model review, source analysis or persistence fails.
 */
async function restoreOrMeasure(id: string, context: RevisionContext) {
  const { store, scanned } = context
  if (!store) return measureRevision(id, context)
  const hit = store.load(id, scanned)
  if (hit) return hit
  const measured = await measureRevision(id, context)
  store.save(measured, scanned)
  return measured
}

/**
 * Pace progress events: every commit while a model reviews, otherwise every hundredth.
 * @param context - Scan-local review adapter.
 * @param done - Revisions completed so far.
 * @returns Whether to notify the observer now.
 */
function reportsProgress(context: RevisionContext, done: number) {
  return Boolean(context.review) || done % 100 === 0
}

/**
 * Measure revisions in order, reporting every reviewed commit or every hundredth otherwise.
 * @param ids - Selected revisions, parents first.
 * @param context - Scan-local adapters, limits and reachable revisions.
 * @param progress - Progress observer receiving completed count, total and commit ID.
 * @returns One measurement per revision in the same order.
 * @throws If a measurement or the observer fails.
 */
async function measureAll(
  ids: readonly string[],
  context: RevisionContext,
  progress: Progress,
) {
  const commits: Commit[] = []
  for (const id of ids) {
    commits.push(await restoreOrMeasure(id, context))
    if (reportsProgress(context, commits.length))
      progress(commits.length, ids.length, id)
  }
  return commits
}

/**
 * Refresh author identities when some measurements came from an earlier scan.
 * @param repo - Reader for the selected repository.
 * @param store - Optional repository-scoped result store.
 * @param commits - Measurements in history order.
 * @returns The commits with current mailmap identities when any were reused.
 * @throws If Git cannot resolve authors.
 */
function attributed(
  repo: ReturnType<typeof repository>,
  store: Results | undefined,
  commits: Commit[],
) {
  return store?.reuse.commits ? repo.resolveAuthors(commits) : commits
}

/**
 * Tell whether the scan covers less than the full history.
 * @param repo - Reader for the selected repository.
 * @param opts - Analysis limits.
 * @returns Whether a commit limit or a shallow clone bounds the scan.
 */
function partial(repo: ReturnType<typeof repository>, opts: ScanOptions) {
  return opts.limit !== undefined || repo.shallow()
}

/**
 * Treat root commits as an inventory baseline when the policy says so.
 * @param history - Measurements in history order.
 * @param settings - Validated analysis policy.
 * @returns The commits to aggregate.
 */
function rooted(history: Commit[], settings: Settings) {
  return settings.analysis.rootPolicy === 'inventory'
    ? history.map(baseline)
    : history
}

/**
 * Rebuild history-wide facts from the currently reachable graph and completed local measurements.
 * @param input - Repository, validated policy, selected profile and progress observer.
 * @param store - Optional repository-scoped checkpoint store.
 * @returns A fresh report including live tags, project inventory and contributors.
 * @throws If Git, inference, analysis or checkpoint persistence fails.
 */
async function collect(input: CollectInput, store?: Results): Promise<Report> {
  const { repoPath, repo, settings, opts, progress } = input
  const review = await reviewerFor(opts, store)
  const ids = repo.history(opts.limit)
  const scanned = new Set(ids)
  const enrich = inventory(repo, settings.analysis.discovery)
  const context = { ...input, store, enrich, scanned, review }
  const commits = await measureAll(ids, context, progress)
  const history = attributed(repo, store, commits)
  const generated = new Date().toISOString()
  return {
    reuse: store?.reuse,
    automation: automationInventory(repo.tree(repo.head), settings.github),
    repo: basename(resolve(repoPath)),
    head: repo.head,
    projects: enrich.restore(repo.head),
    revisions: repo.tags().filter((tag) => scanned.has(tag.commit)),
    reporting: settings.reporting,
    generated,
    activity: summarizeActivity(
      commits,
      generated,
      settings.analysis.activityDays,
      partial(repo, opts),
    ),
    provider: opts.provider,
    model: opts.model,
    ranges: settings.ranges,
    ...compile(rooted(history, settings), settings.analysis.pairing),
  }
}
