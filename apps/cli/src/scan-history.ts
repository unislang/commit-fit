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
} from '@commit-fit/domain'
type ScanOptions = ReviewOptions & {
  limit?: number | undefined
  settings?: Settings
  identity?: string
}
type Progress = (done: number, total: number, id: string) => void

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
  if (!cache || (!cache.analysis && !cache.reviews)) return collect(input)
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

type RevisionContext = {
  repo: ReturnType<typeof repository>
  settings: Settings
  opts: ScanOptions
  review: ((patch: Patch) => Promise<Review>) | null
  enrich: ReturnType<typeof inventory>
  scanned: ReadonlySet<string>
  store: Results | undefined
  grammars: GrammarSnapshot | undefined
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
  const { repo, review, opts, settings, store, enrich, scanned } = context
  const input = repo.inspect(id, false)
  if (input.diffUnavailable) {
    const metadata = analyze(input, null, settings.analysis)
    return {
      ...metadata,
      links: [],
      findings: [],
      summary:
        'Diff unavailable at a shallow history boundary. Deepen the clone to measure this change.',
    }
  }
  const reader = patchReader(
    input.files,
    review ? (opts.maxDiffChars ?? inferenceDefaults.maxDiffChars) : 0,
  )
  await repo.streamDiff(input, reader.accept)
  const patch = reader.result()
  const source = { ...input, diff: patch.diff }
  const ai =
    review && source.diff && input.parents.length < 2
      ? store
        ? await store.review(source, review)
        : await review(source)
      : null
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

/**
 * Rebuild history-wide facts from the currently reachable graph and completed local measurements.
 * @param input - Repository, validated policy, selected profile and progress observer.
 * @param store - Optional repository-scoped checkpoint store.
 * @returns A fresh report including live tags, project inventory and contributors.
 * @throws If Git, inference, analysis or checkpoint persistence fails.
 */
async function collect(
  input: Pick<RevisionContext, 'repo' | 'settings' | 'opts' | 'grammars'> & {
    repoPath: string
    progress: Progress
  },
  store?: Results,
): Promise<Report> {
  const { repoPath, repo, settings, opts, progress } = input
  const review =
    opts.provider === 'offline'
      ? null
      : (await import('@commit-fit/ai')).reviewer(opts)
  const ids = repo.history(opts.limit)
  const scanned = new Set(ids)
  const commits: Commit[] = []
  const enrich = inventory(repo, settings.analysis.discovery)
  const context = { ...input, store, enrich, scanned, review }
  for (const id of ids) {
    const hit = store?.load(id, scanned)
    const measured = hit ?? (await measureRevision(id, context))
    if (!hit) store?.save(measured, scanned)
    commits.push(measured)
    if (review || commits.length % 100 === 0)
      progress(commits.length, ids.length, id)
  }
  const history = store?.reuse.commits ? repo.resolveAuthors(commits) : commits
  const inventoryRoots = settings.analysis.rootPolicy === 'inventory'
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
      opts.limit !== undefined || repo.shallow(),
    ),
    provider: opts.provider,
    model: opts.model,
    ranges: settings.ranges,
    ...compile(
      inventoryRoots ? history.map(baseline) : history,
      settings.analysis.pairing,
    ),
  }
}
