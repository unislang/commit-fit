/** @file Read a pinned local Git history and optionally write a new branch. */

import { batchSizes, numstat, sourcePairs } from './git-output.js'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { spawnSync } from 'node:child_process'
import { planRewrite } from './rewrite.js'

import {
  defaults,
  type Patch,
  type Report,
  type Commit,
  type GitSettings,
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
 * Run Git and return its standard output.
 * @param args - Git arguments after the global options.
 * @param input - Optional standard input.
 * @returns Standard output bytes.
 */
type GitRawRun = (args: string[], input?: Buffer) => Buffer
/** Run Git and return its standard output decoded as UTF-8. */
type GitRun = (args: string[], input?: Buffer) => string

/**
 * Bind process options and resolve the immutable history head.
 * @param cwd - Local repository path.
 * @param options - Configured executable and limits.
 * @returns Git operations with their bound working directory.
 * @throws For process errors or an invalid HEAD.
 */
function connection(cwd: string, options: GitSettings) {
  /**
   * Run Git with replacement objects disabled and bounded output.
   * @param args - Git argument vector.
   * @param input - Optional bytes for standard input.
   * @returns Unmodified standard output.
   * @throws If Git fails, is interrupted or exceeds the output buffer.
   */
  function gitRaw(args: string[], input?: Buffer): Buffer {
    const result = spawnSync(
      options.executable,
      ['--no-replace-objects', ...args],
      {
        cwd,
        input,
        maxBuffer: options.maxBuffer,
        windowsHide: true,
      },
    )
    if (result.error) throw result.error
    if (result.status !== 0)
      throw Error(result.stderr.toString().trim() || 'Git failed')
    return result.stdout
  }
  /**
   * Decode successful Git output as UTF-8.
   * @param args - Git argument vector.
   * @param input - Optional bytes for standard input.
   * @returns Decoded standard output.
   * @throws On Git process failure.
   */
  const git = (args: string[], input?: Buffer) => gitRaw(args, input).toString()
  const head = git(['rev-parse', '--verify', 'HEAD^{commit}']).trim()

  return { head, cwd, options, git, gitRaw }
}
type Connection = ReturnType<typeof connection>
/**
 * Prepare first-parent patch context.
 * @param patch - Revision and parents.
 * @param context - Number of unchanged lines.
 * @returns Git patch arguments.
 */
function patchArgs(patch: Pick<Patch, 'id' | 'parents'>, context: number) {
  return [...diffArgs(patch.id, patch.parents), '-p', '-U' + String(context)]
}
/**
 * Decode author and timestamp metadata without interpreting subject contents.
 * @param git - Text-based Git command runner.
 * @param id - Resolved revision.
 * @returns Revision identity and its direct parents.
 * @throws For an invalid metadata record.
 */
function metadata(git: GitRun, id: string) {
  const [parentList, name, email, date, committedAt, subject, message] = git([
    'show',
    '-s',
    '--format=%P%x00%aN%x00%aE%x00%aI%x00%cI%x00%s%x00%B',
    id,
  ]).split('\0')
  if (
    parentList === undefined ||
    name === undefined ||
    email === undefined ||
    date === undefined ||
    committedAt === undefined ||
    subject === undefined ||
    message === undefined
  )
    throw Error('Invalid commit metadata')
  const parents = parentList.split(' ').filter(Boolean)

  return { id, parents, name, email, date, committedAt, subject, message }
}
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
  { gitRaw, options }: Connection,
  requests: string[],
  paths: string[],
  width: number,
  maxBytes: number,
) {
  const sizes = batchSizes(
    gitRaw(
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
      options.maxBuffer,
  }
}
/**
 * Resolve an abbreviated object ID to a pinned commit before reading paths.
 * @param ctx - Pinned Git connection.
 * @param revision - Full or abbreviated hexadecimal Git object ID.
 * @returns Full ID of the selected commit.
 * @throws If the ID is invalid, ambiguous or unavailable.
 */
function resolveCommit({ git }: Connection, revision: string) {
  if (!/^[0-9a-f]{4,64}$/i.test(revision))
    throw Error('Expected a Git commit ID')
  const id = git([
    'rev-parse',
    '--verify',
    '--end-of-options',
    `${revision.toLowerCase()}^{commit}`,
  ]).trim()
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
function history({ git, head }: Connection, limit?: number) {
  return git([
    'rev-list',
    '--topo-order',
    ...(limit ? ['-n', String(limit)] : []),
    head,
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
function read({ gitRaw }: Connection, id: string) {
  const raw = gitRaw(['cat-file', 'commit', id])
  const split = raw.indexOf('\n\n')
  if (split < 0) throw Error('Malformed commit ' + id)
  const header = raw.subarray(0, split).toString('latin1')
  const message = raw.subarray(split + 2)
  return { header, message }
}
/**
 * Construct reproducible root or first-parent diff arguments.
 * @param id - Commit object ID.
 * @param parents - Parent IDs in Git order.
 * @returns Shared arguments for statistics and patches.
 */
function diffArgs(id: string, parents: string[]) {
  return [
    'diff-tree',
    '--no-commit-id',
    '--no-ext-diff',
    '--no-textconv',
    '--no-renames',
    '--no-color',
    '--root',
    '-r',
    ...parents.slice(0, 1),
    id,
  ]
}
/**
 * Read the patch line by line without retaining it in memory.
 * @param ctx - Pinned Git connection.
 * @param patch - Revision ID and parents.
 * @param accept - Consumer of each decoded line.
 * @returns A promise resolving after successful process exit.
 * @throws If Git or the line consumer fails.
 */
async function streamDiff(
  { cwd, options }: Connection,
  patch: Pick<Patch, 'id' | 'parents' | 'diffUnavailable'>,
  accept: (line: string) => void,
) {
  if (patch.diffUnavailable) return
  const args = patchArgs(patch, options.context)
  const child = spawn(options.executable, ['--no-replace-objects', ...args], {
    cwd,
    windowsHide: true,
  })
  child.stdin.end()
  const closed = new Promise<number | null>((resolve, reject) => {
    child.on('error', reject)
    child.on('close', resolve)
  })
  let error = ''
  child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
    if (error.length < 4096) error += chunk
  })
  try {
    for await (const line of createInterface({
      input: child.stdout,
      crlfDelay: Infinity,
    }))
      accept(line)
  } catch (error) {
    child.kill()
    throw error
  }
  const status = await closed
  if (status !== 0) throw Error(error.trim() || 'Patch read failed')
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
  const { git, options } = ctx
  const data = metadata(git, id)
  const { parents } = data
  if (!parents.length) {
    // Git hides the parents of a shallow boundary in %P. The object still records them.
    const recorded = Array.from(
      read(ctx, id).header.matchAll(/^parent ([0-9a-f]+)$/gm),
      (m) => String(m[1]),
    )
    if (recorded.length)
      return {
        ...data,
        parents: recorded,
        files: [],
        diff: '',
        diffUnavailable: 'shallow',
      }
  }
  const base = diffArgs(id, parents)
  const files = git([...base, '--numstat', '-z'])
    .split('\0')
    .filter(Boolean)
    .map(numstat)
  const diff = includeDiff
    ? git([...base, '-p', '-U' + String(options.context)])
    : ''
  return { ...data, files, diff }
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
function sources(
  ctx: Connection,
  patch: Pick<Patch, 'parents' | 'id'>,
  paths: string[],
  maxBytes?: number,
): Map<string, { before: string; after: string }> {
  if (!paths.length) return new Map()
  if (paths.some((path) => /[\n\0]/.test(path)))
    throw Error('Invalid Git batch path')
  const [parent] = patch.parents
  const revisions = parent ? [parent, patch.id] : [patch.id]
  const requests = paths.flatMap((path) =>
    revisions.map((id) => id + ':' + path),
  )
  if (maxBytes !== undefined) {
    const batch = sourceBatch(ctx, requests, paths, revisions.length, maxBytes)
    const { valid, overflow } = batch
    if (!valid.length) return new Map()
    if (valid.length !== paths.length)
      return sources(ctx, patch, valid, maxBytes)
    if (overflow) {
      if (paths.length === 1) return new Map()
      const split = Math.floor(paths.length / 2)
      return new Map([
        ...sources(ctx, patch, paths.slice(0, split), maxBytes),
        ...sources(ctx, patch, paths.slice(split), maxBytes),
      ])
    }
  }
  return fetchPairs(ctx.gitRaw, requests, paths, Boolean(parent))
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
 * Preview a validated plan or publish it under a new branch.
 * @param ctx - Pinned Git connection.
 * @param report - Report covering the complete pinned history.
 * @param branch - Optional destination branch name.
 * @returns Proposed title changes and revision mapping.
 * @throws On incomplete history, invalid plans, branch conflicts or write failures.
 */
function rewrite(ctx: Connection, report: Report, branch?: string) {
  const { git, head } = ctx
  if (
    report.head !== head ||
    git(['rev-parse', '--is-shallow-repository']).trim() === 'true'
  )
    throw Error('Need a full scan of current HEAD in a complete repository')
  const ref = 'refs/heads/' + (branch ?? '')
  if (branch !== undefined) {
    if (!branch || branch.startsWith('-')) throw Error('Invalid branch name')
    git(['check-ref-format', ref])
  }
  const plan = planRewrite(report, history(ctx), read.bind(undefined, ctx))
  if (branch) {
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
  return { changes: plan.changes, mapping: plan.mapping }
}
/**
 * Read tags and their referenced commits.
 * @param ctx - Pinned Git connection.
 * @returns Tag labels and revision IDs.
 * @throws If Git cannot enumerate tags.
 */
function tags({ git }: Connection) {
  const lines = git([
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
function tree({ git }: Connection, id: string) {
  return git(['ls-tree', '-rlz', '--full-tree', id])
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
function shallow({ git }: Connection) {
  return git(['rev-parse', '--is-shallow-repository']).trim() === 'true'
}
/**
 * Re-resolve mailmap identities for checkpointed revisions without reading their diffs.
 * @param ctx - Pinned Git connection.
 * @param commits - Measured history in report order.
 * @returns Equivalent history with identities from the current Git mailmap.
 * @throws If Git fails or returns incomplete or reordered metadata.
 */
function resolveAuthors({ git }: Connection, commits: readonly Commit[]) {
  const result: Commit[] = []
  for (let i = 0; i < commits.length; i += 256) {
    const batch = commits.slice(i, i + 256)
    const fields = git([
      'log',
      '--no-walk=unsorted',
      '--no-notes',
      '--no-show-signature',
      '-z',
      '--format=%H%x00%aN%x00%aE',
      ...batch.map((c) => c.id),
    ]).split('\0')
    for (const [index, commit] of batch.entries()) {
      const [id, name, email] = fields.slice(index * 3, index * 3 + 3)
      if (commit.id !== id || name === undefined || email === undefined)
        throw Error('Invalid Git author metadata')
      result.push({
        ...commit,
        name,
        email,
        author: email.toLowerCase() || name,
      })
    }
  }
  return result
}
