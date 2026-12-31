/** @file Store validated per-commit checkpoints and independent bounded-input model results. */

import type { DatabaseSync } from 'node:sqlite'
import {
  type CacheSettings,
  type ReviewOptions,
  type Commit,
  type Review,
  type Patch,
  reportSchema,
  reviewSchema,
  inferenceDefaults,
  presets,
} from '@commit-fit/domain'
import { z } from 'zod'
import { fingerprint } from '../fingerprint.js'
const checkpointSchema = z.object({
  commit: reportSchema.shape.commits.element,
  parentIncluded: z.boolean(),
})

/**
 * Identify the first-parent context that controls project attribution at a scan boundary.
 * @param commit - Original measurement.
 * @param selected - Current reachable sample.
 * @returns Whether the selected history provides first-parent project metadata.
 */
function parentIncluded(commit: Commit, selected: ReadonlySet<string>) {
  const parent = commit.parents[0]
  return parent !== undefined && selected.has(parent)
}

/**
 * Resolve the sampling settings that shape a model response.
 * @param profile - Selected inference settings.
 * @returns Effective temperature and diff budget.
 */
function sampling(profile: ReviewOptions) {
  return [
    profile.temperature ?? inferenceDefaults.temperature,
    profile.maxDiffChars ?? inferenceDefaults.maxDiffChars,
  ]
}

/**
 * Fingerprint every setting that changes what a model sees or returns.
 * @param settings - Retention and revision policy.
 * @param identity - Repository identity independent of the temporary clone directory.
 * @param profile - Selected inference settings without resolved key values.
 * @returns Opaque inference contract key.
 */
function modelKey(
  settings: CacheSettings,
  identity: string,
  profile: ReviewOptions,
) {
  return fingerprint([
    'patch-review-v1',
    settings.revision,
    identity,
    profile.provider,
    profile.model,
    profile.url ?? presets.get(profile.provider),
    profile.keyEnv,
    ...sampling(profile),
  ])
}

/**
 * Decide whether complete commit measurements may be checkpointed.
 * @param settings - Retention policy.
 * @param profile - Selected inference settings.
 * @returns Whether analysis reuse is enabled and its reviews are reproducible.
 */
function reusable(settings: CacheSettings, profile: ReviewOptions) {
  return (
    settings.analysis && (profile.provider === 'offline' || settings.reviews)
  )
}

/**
 * Parse a stored body against the contract of its entry type.
 * @param body - Serialized record.
 * @param schema - Contract for the requested entry type.
 * @returns A validated record or undefined for a malformed entry.
 */
function decode<T>(body: string, schema: z.ZodType<T>) {
  try {
    return schema.parse(JSON.parse(body))
  } catch {
    return undefined
  }
}

type Checkpoint = z.infer<typeof checkpointSchema>

/**
 * Accept a checkpoint only for the same revision under the same boundary context.
 * @param record - Stored checkpoint, if any.
 * @param id - Currently reachable revision.
 * @param selected - Current reachable sample.
 * @returns Whether the record can replace a fresh measurement.
 */
function current(
  record: Checkpoint | undefined,
  id: string,
  selected: ReadonlySet<string>,
): record is Checkpoint {
  return (
    record?.commit.id === id &&
    record.parentIncluded === parentIncluded(record.commit, selected)
  )
}

/**
 * Create a read-through result store scoped to one repository and inference contract.
 * @param db - Scan-local connection to persistent result storage.
 * @param settings - Retention and revision policy.
 * @param identity - Repository identity independent of the temporary clone directory.
 * @param profile - Selected inference settings without resolved key values.
 * @param analysis - Fingerprint covering Git, analysis and history boundary semantics.
 * @returns Scoped lookup, checkpoint and review operations.
 * @throws On database errors during initialization or expiration.
 */
export function results(
  db: DatabaseSync,
  settings: CacheSettings,
  identity: string,
  profile: ReviewOptions,
  analysis: string,
) {
  const ttl = settings.ttlHours * 3600000
  db.exec(
    'CREATE TABLE IF NOT EXISTS results (key TEXT PRIMARY KEY, body TEXT NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL); CREATE INDEX IF NOT EXISTS expiration ON results(expires)',
  )
  db.prepare('DELETE FROM results WHERE expires <= ?').run(Date.now())
  const read = db.prepare(
    'SELECT body FROM results WHERE key=? AND created BETWEEN ? AND ? AND expires > ?',
  )
  const write = db.prepare('INSERT OR REPLACE INTO results VALUES (?,?,?,?)')
  const model = modelKey(settings, identity, profile)
  const incremental = reusable(settings, profile)
  const reuse = { commits: 0, reviews: 0, analyzed: 0, requests: 0 }
  /**
   * Validate a stored value before exposing it to analysis.
   * @param key - Hashed lookup key.
   * @param schema - Contract for the requested entry type.
   * @returns A validated record or undefined on a missing, expired or malformed entry.
   * @throws If the database read fails.
   */
  function lookup<T>(key: string, schema: z.ZodType<T>) {
    const now = Date.now()
    const body = read.get(key, now - ttl, now, now)?.body
    if (typeof body !== 'string') return undefined
    return decode(body, schema)
  }
  /**
   * Read a review only when review reuse is enabled.
   * @param key - Hashed model input.
   * @returns A stored review or undefined.
   * @throws If the database read fails.
   */
  function remembered(key: string) {
    return settings.reviews ? lookup(key, reviewSchema) : undefined
  }
  /**
   * Namespace immutable object IDs by inference and analysis policy.
   * @param id - Full Git revision ID.
   * @returns Opaque checkpoint key.
   */
  const commitKey = (id: string) =>
    fingerprint(['analysis-v6', model, analysis, id])
  /**
   * Read a commit checkpoint only when analysis reuse is enabled.
   * @param id - Full Git revision ID.
   * @returns A stored checkpoint or undefined.
   * @throws If the database read fails.
   */
  function checkpoint(id: string) {
    return incremental ? lookup(commitKey(id), checkpointSchema) : undefined
  }
  return {
    reuse,
    /**
     * Restore a completed measurement before history-wide aggregation.
     * @param id - Currently reachable revision.
     * @param selected - Current reachable sample.
     * @returns Its original measurement if eligible, otherwise undefined.
     * @throws If the local database read fails.
     */
    load(id: string, selected: ReadonlySet<string> = new Set()) {
      const record = checkpoint(id)
      if (!current(record, id, selected)) return undefined
      reuse.commits++
      return record.commit
    },
    /**
     * Checkpoint one complete analysis without derived follow-up findings.
     * @param commit - Fully measured revision.
     * @param selected - Current reachable sample.
     * @throws If persistence fails.
     */
    save(commit: Commit, selected: ReadonlySet<string> = new Set()) {
      reuse.analyzed++
      if (incremental)
        write.run(
          commitKey(commit.id),
          JSON.stringify({
            commit,
            parentIncluded: parentIncluded(commit, selected),
          }),
          Date.now(),
          Date.now() + ttl,
        )
    },
    /**
     * Reuse only successful structured generations with identical model-visible input.
     * @param patch - Subject and bounded diff including the truncation sentinel.
     * @param generate - Mastra review operation for a cache miss.
     * @returns Validated model review.
     * @throws If model execution, schema validation or storage fails.
     */
    async review(patch: Patch, generate: (patch: Patch) => Promise<Review>) {
      const key = fingerprint(['review', model, patch.subject, patch.diff])
      const hit = remembered(key)
      if (hit) {
        reuse.reviews++
        return hit
      }
      reuse.requests++
      const value = reviewSchema.parse(await generate(patch))
      if (settings.reviews)
        write.run(key, JSON.stringify(value), Date.now(), Date.now() + ttl)
      return value
    },
  }
}
export type Results = ReturnType<typeof results>
