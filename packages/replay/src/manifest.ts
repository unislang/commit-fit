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

type Git = (...args: string[]) => string
type Manifest = z.infer<typeof manifestSchema>
type Range = Readonly<{ base: string; head: string; changed: string[] }>

/**
 * Bind literal-path Git reads with object substitution disabled.
 * @param repo - Local repository.
 * @param settings - Git settings.
 * @returns Runner that decodes command output.
 */
function runner(repo: string, settings: Settings): Git {
  return (...args) =>
    execFileSync(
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
 * @param git - Bound Git runner.
 * @param ref - Git ref or object ID.
 * @returns Full revision ID.
 */
function revision(git: Git, ref: string) {
  return git(
    'rev-parse',
    '--verify',
    '--end-of-options',
    ref + '^{commit}',
  ).trim()
}
/**
 * Resolve the replayed range and list the paths it changed.
 * @param git - Bound Git runner.
 * @param manifest - Validated manifest.
 * @returns Base and head revisions with changed paths.
 * @throws Unless the base is a strict ancestor of the head.
 */
function range(git: Git, manifest: Manifest): Range {
  const base = revision(git, manifest.base)
  const head = revision(git, manifest.head)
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
  return { base, head, changed }
}
/**
 * Combine instruction files in the specified order.
 * @param file - Manifest filename.
 * @param paths - Paths relative to the manifest.
 * @returns Guidance text for one variant.
 */
function instructions(file: string, paths: string[]) {
  return paths
    .map((p) => readFileSync(resolve(dirname(file), p), 'utf8'))
    .join('\n\n')
}
/**
 * Combine each variant's instruction files in the specified order.
 * @param file - Manifest filename.
 * @param manifest - Validated manifest.
 * @returns Guidance text for the baseline and the candidate.
 * @throws If an instruction file cannot be read or both variants are identical.
 */
function guidance(file: string, manifest: Manifest) {
  const baseline = instructions(file, manifest.baseline)
  const candidate = instructions(file, manifest.candidate)
  if (baseline === candidate) throw Error('Guidance must differ')
  return { baseline, candidate }
}
/**
 * Read the path of a tree entry that is a requested regular file.
 * @param row - One ls-tree record.
 * @param paths - Task file and context paths.
 * @returns Path of the entry.
 * @throws For directories, links, submodules or unrequested paths.
 */
function regularFile(row: string, paths: string[]) {
  const name = row.slice(row.indexOf('\t') + 1)
  if (!paths.includes(name) || !row.startsWith('100'))
    throw Error('Only individual regular files can be replayed')
  return name
}
/**
 * Read one blob as text.
 * @param git - Bound Git runner.
 * @param ref - Pinned revision.
 * @param name - Path of a regular file.
 * @returns Decoded file contents.
 * @throws For binary or invalid UTF-8 contents.
 */
function blob(git: Git, ref: string, name: string) {
  const source = git('cat-file', 'blob', ref + ':' + name)
  if (source.includes('\0') || source.includes('\uFFFD'))
    throw Error('Expected UTF-8 text files')
  return source
}
/**
 * Read regular text blobs for the allowed paths.
 * @param git - Bound Git runner.
 * @param ref - Pinned revision.
 * @param paths - Task file and context paths.
 * @returns Map of present file contents.
 */
function snapshot(git: Git, ref: string, paths: string[]): Files {
  const rows = git('ls-tree', '--full-tree', '-rz', ref, '--', ...paths)
    .split('\0')
    .filter(Boolean)
  return new Map(
    rows.map((row) => {
      const name = regularFile(row, paths)
      return [name, blob(git, ref, name)]
    }),
  )
}
/**
 * Require distinct task paths that include a file changed by the PR.
 * @param task - Manifest task.
 * @param changed - Paths changed between base and head.
 * @returns Editable and context paths together.
 * @throws For repeated paths or a task unrelated to the PR.
 */
function taskPaths(task: Task, changed: readonly string[]) {
  const all = [...task.files, ...task.context]
  if (
    new Set(all).size !== all.length ||
    !task.files.some((p) => changed.includes(p))
  )
    throw Error('Task must map to a PR change with distinct paths')
  return all
}
/**
 * Reconstruct one task's base and reference snapshots and its commits.
 * @param git - Bound Git runner.
 * @param task - Manifest task.
 * @param span - Base and head revisions with changed paths.
 * @returns Task with its snapshots and mapped revisions.
 * @throws For invalid paths, missing context or an empty commit mapping.
 */
function prepareTask(git: Git, task: Task, span: Range): PreparedTask {
  const { base, head, changed } = span
  const initial = snapshot(git, base, taskPaths(task, changed))
  if (task.context.some((p) => !initial.has(p)))
    throw Error('Missing base context')
  const reference = snapshot(git, head, task.files)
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
  const git = runner(repo, settings)
  const span = range(git, manifest)
  const { baseline, candidate } = guidance(file, manifest)
  const tasks = manifest.tasks.map((task) => prepareTask(git, task, span))
  return {
    pr: manifest.pr,
    base: span.base,
    head: span.head,
    changed: span.changed,
    baseline,
    candidate,
    tasks,
    repetitions: manifest.repetitions,
    maxSteps: manifest.maxSteps,
  }
}
