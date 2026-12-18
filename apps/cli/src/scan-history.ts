/** @file Stream local Git history through analysis, optional model review and aggregation. */

import { withDatabase } from './cache/database.js'
import { results, type Results } from './cache/results.js'
import { fingerprint } from './fingerprint.js'
import { basename, resolve } from 'node:path'
import { repository } from '@commit-fit/git'
import {
  baseline,
  compile,
  inventory,
  automationInventory,
} from '@commit-fit/analysis'
import { analyze, measureComplexity, patchReader } from '@commit-fit/analysis'
import {
  defaults,
  inferenceDefaults,
  summarizeActivity,
  type Settings,
  type ReviewOptions,
  type Commit,
  type Report,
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
  const cache = settings.cache
  if (!cache || (!cache.analysis && !cache.reviews))
    return collect(repoPath, repo, settings, opts, progress)
  const policy = fingerprint([settings.analysis, settings.git])
  return withDatabase(cache, 'results', (db) =>
    collect(
      repoPath,
      repo,
      settings,
      opts,
      progress,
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

/**
 * Rebuild history-wide facts from the currently reachable graph and completed local measurements.
 * @param repoPath - Display path of the repository.
 * @param repo - Adapter pinned to the scanned HEAD.
 * @param settings - Validated scan policy.
 * @param opts - Selected profile and history limit.
 * @param progress - Completion observer.
 * @param store - Optional repository-scoped checkpoint store.
 * @returns A fresh report including live tags, project inventory and contributors.
 * @throws If Git, inference, analysis or checkpoint persistence fails.
 */
async function collect(
  repoPath: string,
  repo: ReturnType<typeof repository>,
  settings: Settings,
  opts: ScanOptions,
  progress: Progress,
  store?: Results,
): Promise<Report> {
  const review =
    opts.provider === 'offline'
      ? null
      : (await import('@commit-fit/ai')).reviewer(opts)
  const ids = repo.history(opts.limit)
  const scanned = new Set(ids)
  const commits: Commit[] = []
  const enrich = inventory(repo, settings.analysis.discovery)
  let projects: Report['projects'] = []
  for (const id of ids) {
    const hit = store?.load(id, scanned)
    if (hit) {
      commits.push(hit)
      if (id === repo.head) projects = enrich.restore(id)
      if (review || commits.length % 100 === 0)
        progress(commits.length, ids.length, id)
      continue
    }
    const input = repo.inspect(id, false)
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
    const c = analyze(
      source,
      ai,
      settings.analysis,
      opts.maxDiffChars,
      patch,
      readSources,
    )
    const enriched = enrich(c, input.message, scanned)
    if (id === repo.head) projects = enriched.projects()
    const measured = measureComplexity(
      enriched.commit,
      readSources,
      settings.analysis.complexity,
    )
    store?.save(measured, scanned)
    commits.push(measured)
    if (review || commits.length % 100 === 0)
      progress(commits.length, ids.length, id)
  }
  const inventoryRoots =
    settings.analysis.rootPolicy === 'inventory' && !repo.shallow()
  const generated = new Date().toISOString()
  const report: Report = {
    reuse: store?.reuse,
    automation: automationInventory(repo.tree(repo.head), settings.github),
    repo: basename(resolve(repoPath)),
    head: repo.head,
    projects,
    revisions: repo.tags().filter((tag) => scanned.has(tag.commit)),
    reporting: settings.reporting,
    generated,
    activity: summarizeActivity(
      commits,
      generated,
      settings.analysis.activityDays,
      opts.limit !== undefined,
    ),
    provider: opts.provider,
    model: opts.model,
    ranges: settings.ranges,
    ...compile(
      inventoryRoots ? commits.map(baseline) : commits,
      settings.analysis.pairing,
    ),
  }

  return report
}
