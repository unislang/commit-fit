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
  const installed: { destination: string; backup: string | undefined }[] = []
  let recovery = false
  try {
    const pending = Object.entries(files).map(([file, body]) => {
      if (!/^[a-z][a-z0-9.-]*\.(json|html|csv)$/.test(file))
        throw Error('Invalid report filename')
      const destination = join(out, file)
      const old = lstatSync(destination, { throwIfNoEntry: false })
      if (old && !old.isFile()) throw Error('Expected a regular report file')
      const backup = old ? join(stage, 'previous-' + file) : undefined
      if (backup) copyFileSync(destination, backup)
      const source = join(stage, 'next-' + file)
      writeFileSync(source, body, { flag: 'wx', mode: 0o600 })
      return { source, destination, backup }
    })
    for (const item of pending) {
      install(item.source, item.destination)
      installed.push(item)
    }
  } catch (error) {
    recovery = true
    try {
      for (const { backup, destination } of installed.reverse()) {
        if (backup) renameSync(backup, destination)
        else rmSync(destination, { force: true })
      }
    } catch (rollback) {
      throw new AggregateError(
        [error, rollback],
        'Report recovery files retained in ' + stage,
        { cause: rollback },
      )
    }
    recovery = false
    throw error
  } finally {
    if (!recovery)
      rmSync(stage, { recursive: true, force: true, maxRetries: 3 })
  }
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
