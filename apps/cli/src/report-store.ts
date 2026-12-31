/** @file Persist report files and derive the machine-readable alert stream. */

import {
  mkdirSync,
  mkdtempSync,
  copyFileSync,
  lstatSync,
  readFileSync,
  renameSync,
  writeFileSync,
  rmSync,
} from 'node:fs'
import { randomUUID } from 'node:crypto'
import { resolve, join } from 'node:path'
import { reportSchema, type Commit } from '@commit-fit/domain'

/** One report file written to the staging directory, with a copy of the version it replaces. */
type Staged = {
  source: string
  destination: string
  backup: string | undefined
}

/**
 * Copy the current version of a report file into the staging directory.
 * @param destination - Published location of the report file.
 * @param backup - Staging location for the previous version.
 * @returns The backup path, or undefined when no previous version exists.
 * @throws If the destination is not a regular file or cannot be copied.
 */
function backUp(destination: string, backup: string) {
  const old = lstatSync(destination, { throwIfNoEntry: false })
  if (!old) return undefined
  if (!old.isFile()) throw Error('Expected a regular report file')
  copyFileSync(destination, backup)
  return backup
}

/**
 * Write the next version of one report file beside a backup of the current one.
 * @param out - Report directory dedicated to this invocation.
 * @param stage - Private staging directory inside the report directory.
 * @param file - Trusted output name.
 * @param body - Serialized contents.
 * @returns Staged source, final destination and optional backup.
 * @throws For an invalid name, an irregular destination or a write failure.
 */
function stageFile(out: string, stage: string, file: string, body: string) {
  if (!/^[a-z][a-z0-9.-]*\.(json|html|csv)$/.test(file))
    throw Error('Invalid report filename')
  const destination = join(out, file)
  const backup = backUp(destination, join(stage, 'previous-' + file))
  const source = join(stage, 'next-' + file)
  writeFileSync(source, body, { flag: 'wx', mode: 0o600 })
  return { source, destination, backup }
}

/**
 * Move staged files into place, remembering each one for a possible rollback.
 * @param pending - Staged files in publication order.
 * @param install - Same-volume replacement operation.
 * @param installed - Files already moved into place, extended in place.
 * @throws If a file cannot be installed.
 */
function installAll(
  pending: readonly Staged[],
  install: typeof renameSync,
  installed: Staged[],
) {
  for (const item of pending) {
    install(item.source, item.destination)
    installed.push(item)
  }
}

/**
 * Put back the previous version of one installed file, or remove a new file.
 * @param item - Installed file with its optional backup.
 * @throws If the file cannot be restored or removed.
 */
function restore(item: Staged) {
  if (item.backup) renameSync(item.backup, item.destination)
  else rmSync(item.destination, { force: true })
}

/**
 * Undo every installed file in reverse order after a failed publication.
 * @param installed - Files already moved into place.
 * @param stage - Staging directory holding the backups.
 * @param error - Failure that interrupted the publication.
 * @throws If a file cannot be restored, naming where the recovery files remain.
 */
function rollBack(installed: Staged[], stage: string, error: unknown) {
  try {
    for (const item of installed.reverse()) restore(item)
  } catch (rollback) {
    throw new AggregateError(
      [error, rollback],
      'Report recovery files retained in ' + stage,
      { cause: rollback },
    )
  }
}

/**
 * Remove the staging directory once its files are installed or rolled back.
 * @param stage - Staging directory.
 * @throws If the directory cannot be removed.
 */
function discard(stage: string) {
  rmSync(stage, { recursive: true, force: true, maxRetries: 3 })
}

/**
 * Prepare an entire report before replacing files and restore earlier versions on a write failure.
 * @param out - Report directory dedicated to this invocation.
 * @param files - Trusted output names and serialized contents in publication order.
 * @param install - Same-volume replacement operation, injectable for failure tests.
 * @throws If staging, installation or rollback fails. Incomplete rollback retains the recovery files.
 */
export function saveBundle(
  out: string,
  files: Readonly<Record<string, string>>,
  install = renameSync,
) {
  mkdirSync(out, { recursive: true })
  const stage = mkdtempSync(join(out, '.commit-fit-stage-'))
  const installed: Staged[] = []
  try {
    const pending = Object.entries(files).map(([file, body]) =>
      stageFile(out, stage, file, body),
    )
    installAll(pending, install, installed)
  } catch (error) {
    // A failed rollback throws here, which retains the recovery files.
    rollBack(installed, stage, error)
    discard(stage)
    throw error
  }
  discard(stage)
}
/**
 * Replace one report file through a unique sibling temporary file.
 * @param out - Destination directory.
 * @param file - Trusted report filename.
 * @param data - Serialized file contents.
 * @throws On directory, write, rename or cleanup failure.
 */
export function save(out: string, file: string, data: string) {
  const path = resolve(out, file)
  mkdirSync(out, { recursive: true })
  const tmp = path + '.' + randomUUID() + '.tmp'
  try {
    writeFileSync(tmp, data, { flag: 'wx', mode: 0o600 })
    renameSync(tmp, path)
  } finally {
    rmSync(tmp, { force: true })
  }
}
/**
 * Validate a saved knowledge file before reuse.
 * @param out - Report directory.
 * @returns Parsed repository report.
 * @throws For missing, malformed or incompatible reports.
 */
export function load(out: string) {
  return reportSchema.parse(
    JSON.parse(readFileSync(join(out, 'knowledge.json'), 'utf8')),
  )
}
/**
 * Associate each finding with its commit and author.
 * @param commits - Analyzed history.
 * @returns Flat list of alerts in commit order.
 */
export function alerts(commits: Commit[]) {
  return commits.flatMap((c) =>
    c.findings.map((f) => ({ id: c.id, author: c.author, ...f })),
  )
}
