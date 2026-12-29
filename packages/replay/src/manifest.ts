/** @file Validate task manifests and reconstruct allowed Git snapshots for PR replay. */

import { z } from 'zod'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import type { Settings } from '@commit-fit/domain'

const text = z.string().trim().min(1)
export const replayPathSchema = z
  .string()
  .min(1)
  .refine(
    (value) =>
      value.trim() === value &&
      !/[\\:\p{Cc}]/u.test(value) &&
      value
        .split('/')
        .every((part) => part !== '' && !/^(?:\.{1,2}|\.git)$/i.test(part)),
    'Expected a relative Git path',
  )
const taskCheck = z.strictObject({
  image: text.regex(/^[\w][\w./:@-]*$/),
  argv: z.array(text).min(1),
  timeoutMs: z.int().positive().default(60000),
})
export type TaskCheck = z.infer<typeof taskCheck>
const taskSchema = z.strictObject({
  id: text,
  prompt: text,
  files: z.array(replayPathSchema).min(1),
  context: z.array(replayPathSchema).default([]),
  check: taskCheck.optional(),
})
export const manifestSchema = z
  .strictObject({
    pr: text,
    base: text,
    head: text,
    baseline: z.array(text),
    candidate: z.array(text),
    repetitions: z.int().min(1).max(50).default(1),
    maxSteps: z.int().min(2).max(100).default(12),
    tasks: z.array(taskSchema).min(1),
  })
  .refine(
    (m) => new Set(m.tasks.map((t) => t.id)).size === m.tasks.length,
    'Task IDs must be unique',
  )

export type Task = z.infer<typeof taskSchema>
export type Files = Map<string, string>
/** A task with its base snapshot, reference snapshot and mapped commits. */
export type PreparedTask = {
  task: Task
  initial: Files
  reference: Files
  commits: string[]
}
/**
 * Fingerprint guidance or source text reproducibly.
 * @param s - Text to hash.
 * @returns Hexadecimal SHA-256 digest.
 */
export const digest = (s: string) =>
  createHash('sha256').update(s).digest('hex')
/**
 * Validate the path-limited Git log before any model or verification work.
 * @param log - One full object ID per line.
 * @param task - Manifest task identifier for errors.
 * @returns Nonempty revision mapping for the replay report.
 * @throws For an empty mapping or unexpected Git output.
 */
export function mappedRevisions(log: string, task: string) {
  const commits = log.trim().split('\n').filter(Boolean)
  if (!commits.length) throw Error('No commits mapped to task ' + task)
  if (commits.some((id) => !/^([0-9a-f]{40}|[0-9a-f]{64})$/.test(id)))
    throw Error('Invalid commit mapping for task ' + task)
  return commits
}

/**
 * Resolve revisions, instructions and editable task inputs before running any agent.
 * @param repo - Local repository.
 * @param file - Manifest filename.
 * @param settings - Git settings.
 * @returns Validated task contexts, guidance and revision metadata.
 * @throws For invalid tasks, inaccessible files, identical guidance or incompatible history.
 */
export function prepare(repo: string, file: string, settings: Settings) {
  const manifest = manifestSchema.parse(
    JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')),
  )
  /**
   * Execute a literal-path Git read with object substitution disabled.
   * @param args - Git command and arguments.
   * @returns Decoded command output.
   * @throws On Git errors or oversized responses.
   */
  function git(...args: string[]) {
    return execFileSync(
      settings.git.executable,
      ['--no-replace-objects', '--literal-pathspecs', ...args],
      {
        cwd: repo,
        maxBuffer: settings.git.maxBuffer,
        windowsHide: true,
        encoding: 'utf8',
      },
    )
  }
  /**
   * Resolve an operator-supplied ref to a commit object.
   * @param ref - Git ref or object ID.
   * @returns Full revision ID.
   * @throws If the ref cannot resolve to a commit.
   */
  const revision = (ref: string) =>
    git('rev-parse', '--verify', '--end-of-options', ref + '^{commit}').trim()
  const base = revision(manifest.base)
  const head = revision(manifest.head)
  if (base === head || git('merge-base', base, head).trim() !== base)
    throw Error(
      'Replay base must be a strict ancestor of head. Use the PR branch point as base.',
    )
  const changed = git(
    'diff',
    '--no-ext-diff',
    '--no-renames',
    '--name-only',
    '-z',
    base,
    head,
  )
    .split('\0')
    .filter(Boolean)
  /**
   * Combine instruction files in the specified order.
   * @param paths - Paths relative to the manifest.
   * @returns Guidance text for one variant.
   * @throws If an instruction file cannot be read.
   */
  const guidance = (paths: string[]) =>
    paths
      .map((p) => readFileSync(resolve(dirname(file), p), 'utf8'))
      .join('\n\n')
  const baseline = guidance(manifest.baseline),
    candidate = guidance(manifest.candidate)
  if (baseline === candidate) throw Error('Guidance must differ')
  /**
   * Read regular text blobs for the allowed paths.
   * @param ref - Pinned revision.
   * @param paths - Task file and context paths.
   * @returns Map of present file contents.
   * @throws For unsupported file modes, invalid text or Git failures.
   */
  function snapshot(ref: string, paths: string[]) {
    const files: Files = new Map()
    for (const row of git('ls-tree', '--full-tree', '-rz', ref, '--', ...paths)
      .split('\0')
      .filter(Boolean)) {
      const name = row.slice(row.indexOf('\t') + 1)
      if (!paths.includes(name) || !row.startsWith('100'))
        throw Error('Only individual regular files can be replayed')
      const source = git('cat-file', 'blob', ref + ':' + name)
      if (source.includes('\0') || source.includes('\uFFFD'))
        throw Error('Expected UTF-8 text files')
      files.set(name, source)
    }
    return files
  }
  const tasks = manifest.tasks.map((task): PreparedTask => {
    const all = [...task.files, ...task.context]
    if (
      new Set(all).size !== all.length ||
      !task.files.some((p) => changed.includes(p))
    )
      throw Error('Task must map to a PR change with distinct paths')
    const initial = snapshot(base, all)
    if (task.context.some((p) => !initial.has(p)))
      throw Error('Missing base context')
    const reference = snapshot(head, task.files)
    const commits = mappedRevisions(
      git(
        'log',
        '--no-notes',
        '--no-show-signature',
        '--full-history',
        '--no-renames',
        '--format=%H',
        base + '..' + head,
        '--',
        ...task.files,
      ),
      task.id,
    )
    return { task, initial, reference, commits }
  })
  return {
    pr: manifest.pr,
    base,
    head,
    changed,
    baseline,
    candidate,
    tasks,
    repetitions: manifest.repetitions,
    maxSteps: manifest.maxSteps,
  }
}
