/** @file Read a pinned local Git history and optionally write a new branch. */

import { connection, type Connection, type GitRun } from './connection.js'
import { numstat } from './git-output.js'
import { diffArgs, streamDiff } from './patch-stream.js'
import { planRewrite } from './rewrite.js'
import { sources } from './source-batches.js'

import {
  defaults,
  type Patch,
  type Report,
  type Commit,
} from '@commit-fit/domain'
/**
 * Bind Git operations to a directory and resolve its initial HEAD.
 * @param cwd - Worktree or bare repository directory.
 * @param options - Git executable and resource limits.
 * @returns Local Git operations bound to the resolved head.
 * @throws If Git cannot resolve the repository head.
 */
export function repository(cwd: string, options = defaults.git) {
  const ctx = connection(cwd, options)
  return {
    head: ctx.head,
    resolveCommit: resolveCommit.bind(undefined, ctx),
    history: history.bind(undefined, ctx),
    streamDiff: streamDiff.bind(undefined, ctx),
    inspect: inspect.bind(undefined, ctx),
    sources: sources.bind(undefined, ctx),
    rewrite: rewrite.bind(undefined, ctx),
    tags: tags.bind(undefined, ctx),
    tree: tree.bind(undefined, ctx),
    shallow: shallow.bind(undefined, ctx),
    resolveAuthors: resolveAuthors.bind(undefined, ctx),
  }
}
/**
 * Read one field of a NUL-delimited Git record.
 * @param fields - Decoded record fields.
 * @param index - Position of the field.
 * @param problem - Message for an incomplete record.
 * @returns Field text, which may be empty.
 * @throws If the record ends before the field.
 */
function field(fields: readonly string[], index: number, problem: string) {
  const value = fields[index]
  if (value === undefined) throw Error(problem)
  return value
}
/**
 * Decode author and timestamp metadata without interpreting subject contents.
 * @param git - Text-based Git command runner.
 * @param id - Resolved revision.
 * @returns Revision identity and its direct parents.
 * @throws For an invalid metadata record.
 */
function metadata(git: GitRun, id: string) {
  const fields = git([
    'show',
    '-s',
    '--format=%P%x00%aN%x00%aE%x00%aI%x00%cI%x00%s%x00%B',
    id,
  ]).split('\0')
  /**
   * Read a required metadata field.
   * @param index - Position in the format string.
   * @returns Field text.
   */
  const at = (index: number) => field(fields, index, 'Invalid commit metadata')
  return {
    id,
    parents: at(0).split(' ').filter(Boolean),
    name: at(1),
    email: at(2),
    date: at(3),
    committedAt: at(4),
    subject: at(5),
    message: at(6),
  }
}
/**
 * Resolve an abbreviated object ID to a pinned commit before reading paths.
 * @param ctx - Pinned Git connection.
 * @param revision - Full or abbreviated hexadecimal Git object ID.
 * @returns Full ID of the selected commit.
 * @throws If the ID is invalid, ambiguous or unavailable.
 */
function resolveCommit(ctx: Connection, revision: string) {
  if (!/^[0-9a-f]{4,64}$/i.test(revision))
    throw Error('Expected a Git commit ID')
  const id = ctx
    .git([
      'rev-parse',
      '--verify',
      '--end-of-options',
      `${revision.toLowerCase()}^{commit}`,
    ])
    .trim()
  if (!id.startsWith(revision.toLowerCase()))
    throw Error('Expected a matching Git commit ID')
  return id
}
/**
 * Enumerate reachable commits in parent-first order.
 * @param ctx - Pinned Git connection.
 * @param limit - Optional maximum number of recent commits.
 * @returns Ordered object IDs.
 * @throws If revision traversal fails.
 */
function history(ctx: Connection, limit?: number) {
  return ctx
    .git([
      'rev-list',
      '--topo-order',
      ...(limit ? ['-n', String(limit)] : []),
      ctx.head,
    ])
    .trim()
    .split('\n')
    .reverse()
}
/**
 * Split raw commit headers from message bytes.
 * @param ctx - Pinned Git connection.
 * @param id - Commit object ID.
 * @returns Lossless header representation and message bytes.
 * @throws If Git fails or the header separator is missing.
 */
function read(ctx: Connection, id: string) {
  const raw = ctx.gitRaw(['cat-file', 'commit', id])
  const split = raw.indexOf('\n\n')
  if (split < 0) throw Error('Malformed commit ' + id)
  const header = raw.subarray(0, split).toString('latin1')
  const message = raw.subarray(split + 2)
  return { header, message }
}
/**
 * Recover parents that Git hides at a shallow boundary.
 * Git omits them from %P, but the commit object still records them.
 * @param ctx - Pinned Git connection.
 * @param id - Commit object ID.
 * @param parents - Parents reported by Git.
 * @returns Recorded parents of a boundary commit, otherwise none.
 * @throws If the commit object cannot be read.
 */
function hiddenParents(ctx: Connection, id: string, parents: string[]) {
  if (parents.length) return []
  return Array.from(
    read(ctx, id).header.matchAll(/^parent ([0-9a-f]+)$/gm),
    (m) => String(m[1]),
  )
}
/**
 * Read file statistics and optionally the patch text of a revision.
 * @param ctx - Pinned Git connection.
 * @param patch - Revision ID and parents.
 * @param includeDiff - Whether to materialize the diff.
 * @returns Changed files and patch text, empty when not requested.
 * @throws On Git errors or malformed statistics.
 */
function changes(
  ctx: Connection,
  patch: Pick<Patch, 'id' | 'parents'>,
  includeDiff: boolean,
) {
  const { git, options } = ctx
  const base = diffArgs(patch.id, patch.parents)
  const files = git([...base, '--numstat', '-z'])
    .split('\0')
    .filter(Boolean)
    .map(numstat)
  const diff = includeDiff
    ? git([...base, '-p', '-U' + String(options.context)])
    : ''
  return { files, diff }
}
/**
 * Read author metadata, file statistics and optionally patch text.
 * @param ctx - Pinned Git connection.
 * @param id - Commit object ID.
 * @param includeDiff - Whether to materialize the diff.
 * @returns Patch record for analysis.
 * @throws On Git errors or malformed metadata or statistics.
 */
function inspect(ctx: Connection, id: string, includeDiff = true): Patch {
  const data = metadata(ctx.git, id)
  const recorded = hiddenParents(ctx, id, data.parents)
  if (recorded.length)
    return {
      ...data,
      parents: recorded,
      files: [],
      diff: '',
      diffUnavailable: 'shallow',
    }
  return { ...data, ...changes(ctx, data, includeDiff) }
}
/**
 * Require a report of the current head in a repository with full ancestry.
 * @param ctx - Pinned Git connection.
 * @param report - Report covering the complete pinned history.
 * @throws If the report is stale or the repository is shallow.
 */
function assertComplete(ctx: Connection, report: Report) {
  if (report.head !== ctx.head || shallow(ctx))
    throw Error('Need a full scan of current HEAD in a complete repository')
}
/**
 * Validate a destination branch and name its ref.
 * @param git - Text-based Git command runner.
 * @param branch - Optional destination branch name.
 * @returns Full ref name, or undefined for a preview.
 * @throws If the name is empty, looks like an option or is not a valid ref.
 */
function branchRef(git: GitRun, branch?: string) {
  if (branch === undefined) return undefined
  // An empty name or a leading dash would be read as something other than a branch.
  if (/^(?:-|$)/.test(branch)) throw Error('Invalid branch name')
  const ref = 'refs/heads/' + branch
  git(['check-ref-format', ref])
  return ref
}
/**
 * Write planned objects and create the branch in one ref transaction.
 * @param ctx - Pinned Git connection.
 * @param plan - Verified rewrite plan.
 * @param ref - Full name of the branch to create.
 * @throws If writing fails, HEAD moved or the branch already exists.
 */
function publish(
  ctx: Connection,
  plan: ReturnType<typeof planRewrite>,
  ref: string,
) {
  const { git, head } = ctx
  plan.writeObjects((data) =>
    git(['hash-object', '-t', 'commit', '-w', '--stdin'], data).trim(),
  )
  // Fail atomically if HEAD moved during planning or the branch already exists.
  git(
    ['update-ref', '--stdin'],
    Buffer.from(
      [
        'start',
        'verify HEAD ' + head,
        'option no-deref',
        'create ' + ref + ' ' + plan.tip,
        'prepare',
        'commit',
        '',
      ].join('\n'),
    ),
  )
}
/**
 * Preview a validated plan or publish it under a new branch.
 * @param ctx - Pinned Git connection.
 * @param report - Report covering the complete pinned history.
 * @param branch - Optional destination branch name.
 * @returns Proposed title changes and revision mapping.
 * @throws On incomplete history, invalid plans, branch conflicts or write failures.
 */
function rewrite(ctx: Connection, report: Report, branch?: string) {
  assertComplete(ctx, report)
  const ref = branchRef(ctx.git, branch)
  const plan = planRewrite(report, history(ctx), read.bind(undefined, ctx))
  if (ref !== undefined) publish(ctx, plan, ref)
  return { changes: plan.changes, mapping: plan.mapping }
}
/**
 * Read tags and their referenced commits.
 * @param ctx - Pinned Git connection.
 * @returns Tag labels and revision IDs.
 * @throws If Git cannot enumerate tags.
 */
function tags(ctx: Connection) {
  const lines = ctx.git([
    'for-each-ref',
    '--format=%(refname:strip=2)%00%(objectname)%00%(*objectname)',
    'refs/tags',
  ])
  return lines
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [name, object, peeled] = line.split('\0')
      return { name: String(name), commit: peeled || String(object) }
    })
}
/**
 * Enumerate tracked files with object sizes.
 * @param ctx - Pinned Git connection.
 * @param id - Tree or commit ID.
 * @returns Path and size records.
 * @throws If Git cannot read the tree.
 */
function tree(ctx: Connection, id: string) {
  return ctx
    .git(['ls-tree', '-rlz', '--full-tree', id])
    .split('\0')
    .filter((row) => row.startsWith('100'))
    .map((row) => {
      const split = row.indexOf('\t')
      return {
        path: row.slice(split + 1),
        bytes: Number(row.slice(0, split).split(/\s+/).at(-1)),
      }
    })
}
/**
 * Detect incomplete ancestry before reusing a result computed against different parents.
 * @param ctx - Pinned Git connection.
 * @returns Whether the working repository has a shallow history boundary.
 * @throws If Git cannot inspect the repository.
 */
function shallow(ctx: Connection) {
  return ctx.git(['rev-parse', '--is-shallow-repository']).trim() === 'true'
}
/**
 * Apply one mailmap record to its checkpointed revision.
 * @param commit - Measured revision.
 * @param record - Object ID, author name and author email from Git.
 * @returns The revision with its current identity.
 * @throws If the record is incomplete or belongs to another revision.
 */
function identify(commit: Commit, record: readonly string[]): Commit {
  const problem = 'Invalid Git author metadata'
  const name = field(record, 1, problem)
  const email = field(record, 2, problem)
  if (commit.id !== record[0]) throw Error(problem)
  return { ...commit, name, email, author: email.toLowerCase() || name }
}
/**
 * Re-resolve identities for one bounded batch of revisions.
 * @param git - Text-based Git command runner.
 * @param batch - Measured revisions in report order.
 * @returns The batch with identities from the current Git mailmap.
 * @throws If Git fails or returns incomplete or reordered metadata.
 */
function resolveBatch(git: GitRun, batch: readonly Commit[]) {
  const fields = git([
    'log',
    '--no-walk=unsorted',
    '--no-notes',
    '--no-show-signature',
    '-z',
    '--format=%H%x00%aN%x00%aE',
    ...batch.map((c) => c.id),
  ]).split('\0')
  return batch.map((commit, index) =>
    identify(commit, fields.slice(index * 3, index * 3 + 3)),
  )
}
/**
 * Re-resolve mailmap identities for checkpointed revisions without reading their diffs.
 * @param ctx - Pinned Git connection.
 * @param commits - Measured history in report order.
 * @returns Equivalent history with identities from the current Git mailmap.
 * @throws If Git fails or returns incomplete or reordered metadata.
 */
function resolveAuthors(ctx: Connection, commits: readonly Commit[]) {
  const size = 256
  const batches = Array.from(
    { length: Math.ceil(commits.length / size) },
    (_, index) => commits.slice(index * size, (index + 1) * size),
  )
  return batches.flatMap((batch) => resolveBatch(ctx.git, batch))
}
