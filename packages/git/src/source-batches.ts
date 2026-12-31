/** @file Read bounded batches of before and after sources for changed paths. */

import type { Patch } from '@commit-fit/domain'
import type { Connection, GitRawRun } from './connection.js'
import { batchSizes, sourcePairs } from './git-output.js'

type Pairs = Map<string, { before: string; after: string }>
type Revisions = Pick<Patch, 'parents' | 'id'>
type Request = Readonly<{ requests: string[]; width: number; paired: boolean }>

/**
 * Check batch bounds before reading any blob contents.
 * @param ctx - Pinned Git connection.
 * @param requests - Revision and path requests.
 * @param paths - Files in request order.
 * @param width - Number of requests per path.
 * @param maxBytes - Maximum bytes per blob.
 * @returns Eligible paths and whether the full batch exceeds the process buffer.
 * @throws For malformed batch output.
 */
function sourceBatch(
  ctx: Connection,
  requests: string[],
  paths: string[],
  width: number,
  maxBytes: number,
) {
  const sizes = batchSizes(
    ctx.gitRaw(
      ['cat-file', '--batch-check'],
      Buffer.from(requests.join('\n') + '\n'),
    ),
    requests.length,
  )
  const valid = paths.filter((_, i) =>
    sizes.slice(i * width, (i + 1) * width).every((n) => n <= maxBytes),
  )

  return {
    valid,
    overflow:
      sizes.reduce((a, b) => a + b, 0) + requests.length * 100 >
      ctx.options.maxBuffer,
  }
}
/**
 * Decode the approved batch without expanding the selected paths.
 * @param gitRaw - Bound process runner.
 * @param requests - Ordered revision and path requests.
 * @param paths - Eligible file names.
 * @param paired - Whether both parent and current blobs are requested.
 * @returns Text pairs keyed by path.
 * @throws If batch output is malformed.
 */
function fetchPairs(
  gitRaw: GitRawRun,
  requests: string[],
  paths: string[],
  paired: boolean,
) {
  const bytes = gitRaw(
    ['cat-file', '--batch'],
    Buffer.from(requests.join('\n') + '\n'),
  )
  return sourcePairs(bytes, paths, paired)
}
/**
 * List the object requests for each path at the first parent and the revision.
 * @param patch - Revision ID and parents.
 * @param paths - Ordered Git paths.
 * @returns Requests in path order, requests per path and whether a parent exists.
 * @throws If a path would break the line framing of a batch.
 */
function batchRequest(patch: Revisions, paths: string[]): Request {
  if (paths.some((path) => /[\n\0]/.test(path)))
    throw Error('Invalid Git batch path')
  const [parent] = patch.parents
  const revisions = parent ? [parent, patch.id] : [patch.id]
  return {
    requests: paths.flatMap((path) => revisions.map((id) => id + ':' + path)),
    width: revisions.length,
    paired: Boolean(parent),
  }
}
/**
 * Read each half of an oversized batch separately.
 * @param ctx - Pinned Git connection.
 * @param patch - Revision ID and parents.
 * @param paths - Ordered Git paths whose combined size exceeds the buffer.
 * @param maxBytes - Size ceiling per object in bytes.
 * @returns Available pairs, none for a single path that cannot be split.
 * @throws If Git output is invalid.
 */
function halves(
  ctx: Connection,
  patch: Revisions,
  paths: string[],
  maxBytes: number,
): Pairs {
  if (paths.length === 1) return new Map()
  const split = Math.floor(paths.length / 2)
  return new Map([
    ...sources(ctx, patch, paths.slice(0, split), maxBytes),
    ...sources(ctx, patch, paths.slice(split), maxBytes),
  ])
}
/**
 * Drop oversized objects and split batches that exceed the process buffer.
 * @param ctx - Pinned Git connection.
 * @param patch - Revision ID and parents.
 * @param paths - Ordered Git paths.
 * @param maxBytes - Size ceiling per object in bytes.
 * @param request - Object requests for the paths.
 * @returns Available pairs keyed by path.
 * @throws If Git output is invalid.
 */
function bounded(
  ctx: Connection,
  patch: Revisions,
  paths: string[],
  maxBytes: number,
  request: Request,
): Pairs {
  const { requests, width, paired } = request
  const batch = sourceBatch(ctx, requests, paths, width, maxBytes)
  if (batch.valid.length !== paths.length)
    return sources(ctx, patch, batch.valid, maxBytes)
  if (batch.overflow) return halves(ctx, patch, paths, maxBytes)
  return fetchPairs(ctx.gitRaw, requests, paths, paired)
}
/**
 * Read bounded batches of source pairs, splitting oversized requests.
 * @param ctx - Pinned Git connection.
 * @param patch - Revision ID and parents.
 * @param paths - Ordered Git paths.
 * @param maxBytes - Optional size ceiling per object in bytes.
 * @returns Available pairs keyed by path.
 * @throws If a path breaks batch framing or Git output is invalid.
 */
export function sources(
  ctx: Connection,
  patch: Revisions,
  paths: string[],
  maxBytes?: number,
): Pairs {
  if (!paths.length) return new Map()
  const request = batchRequest(patch, paths)
  return maxBytes === undefined
    ? fetchPairs(ctx.gitRaw, request.requests, paths, request.paired)
    : bounded(ctx, patch, paths, maxBytes, request)
}
