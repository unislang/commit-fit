/** @file Plan and verify title-only commit replacements while preserving parent topology. */

import { createHash } from 'node:crypto'
import { types, type Report } from '@commit-fit/domain'

/** Original commit header and raw message bytes read before planning a title change. */
export interface Revision {
  header: string
  message: Buffer
}
/** Proposed title replacement for a single original commit object ID. */
export interface Change {
  id: string
  before: string
  after: string
}
const conventional = /^([a-z]+)\([a-z0-9._-]+\)!?: \S/u

/**
 * Check a proposed subject before constructing a Git object.
 * @param title - Proposed title.
 * @throws If the subject violates title constraints.
 */
export function validateTitle(title: string) {
  const type = conventional.exec(title)?.[1]
  if (
    !types.some((t) => t === type) ||
    title.length > 72 ||
    title.trim() !== title ||
    /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}]/u.test(title)
  )
    throw Error('Expected type(scope): description, up to 72 characters')
}

/**
 * Rebuild a commit with its new title and remapped parents.
 * @param id - Original ID.
 * @param revision - Raw header and message.
 * @param title - Validated subject.
 * @param parents - Mapped parent IDs.
 * @returns Replacement object data.
 * @throws When the source commit cannot be safely rewritten.
 */
function transform(
  id: string,
  revision: Revision,
  title: string,
  parents: ReadonlyMap<string, string>,
) {
  const { header, message } = revision
  const updated = header.replace(/^parent (\w+)$/gm, (_, p: string) => {
    const next = parents.get(p)
    if (!next) throw Error('Missing ancestor ' + p)
    return 'parent ' + next
  })
  const newline = message.indexOf(10)
  const first = message.subarray(0, newline < 0 ? message.length : newline)
  const before = first.toString().replace(/\r$/, '')
  if (!Buffer.from(first.toString()).equals(first))
    throw Error('Invalid UTF-8 title in ' + id)
  if (before === title && header === updated) return { before, next: id }
  if (
    /^(gpgsig\S*|mergetag) /m.test(header) ||
    /^encoding (?!utf-8$)/im.test(header)
  )
    throw Error(
      'Cannot safely rewrite signed, mergetag or non-UTF8 commit ' + id,
    )
  const data = Buffer.concat([
    Buffer.from(updated + '\n\n', 'latin1'),
    Buffer.from(title),
    message.subarray(Buffer.byteLength(before)),
  ])
  const next = createHash(id.length === 40 ? 'sha1' : 'sha256')
    .update('commit ' + String(data.length) + '\0')
    .update(data)
    .digest('hex')
  return { before, next, data }
}

// Planning is read-only. Retain IDs and titles, not the entire commit history in buffers.
/**
 * Verify scan coverage and compute replacement objects without moving a ref.
 * @param report - Complete scan report.
 * @param ids - Ordered reachable IDs.
 * @param read - Raw commit reader.
 * @returns Change list, mapping and deferred object writer.
 * @throws If history or revision metadata conflicts with the report.
 */
export function planRewrite(
  report: Report,
  ids: readonly string[],
  read: (id: string) => Revision,
) {
  if (ids.length !== report.commits.length)
    throw Error('Run scan without --limit before rewriting')
  const mapping = new Map<string, string>()
  const used = new Set<string>()
  const changes: Change[] = []
  const pending: { id: string; title: string; next: string }[] = []
  for (const [i, id] of ids.entries()) {
    const entry = report.commits[i]
    if (entry?.id !== id)
      throw Error('Missing or reordered plan entry for ' + id)
    validateTitle(entry.title)
    const { before, next } = transform(id, read(id), entry.title, mapping)
    if (used.has(next))
      throw Error(
        'Two revisions would collapse into ' +
          next +
          '. Choose distinct titles.',
      )
    used.add(next)
    mapping.set(id, next)
    if (before !== entry.title) changes.push({ id, before, after: entry.title })
    if (id !== next) pending.push({ id, title: entry.title, next })
  }
  const tip = mapping.get(report.head)
  if (!tip) throw Error('Missing rewritten HEAD')
  /**
   * Persist planned objects and compare Git’s IDs with the plan.
   * @param write - Callback writing a raw commit and returning its ID.
   * @throws If writing fails or Git produces an unexpected ID.
   */
  function writeObjects(write: (data: Buffer) => string) {
    for (const item of pending) {
      const { data, next } = transform(
        item.id,
        read(item.id),
        item.title,
        mapping,
      )
      if (!data || item.next !== next || write(data) !== next)
        throw Error('Object verification failed for ' + item.id)
    }
  }
  return { tip, changes, mapping: Object.fromEntries(mapping), writeObjects }
}
