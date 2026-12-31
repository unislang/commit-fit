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
 * Check length, surrounding whitespace and invisible characters of a subject.
 * @param title - Proposed title.
 * @returns Whether the subject is a short single line of visible text.
 */
function wellFormed(title: string) {
  return (
    title.length <= 72 &&
    title.trim() === title &&
    !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}]/u.test(title)
  )
}

/**
 * Read the conventional commit type that starts a subject.
 * @param title - Proposed title.
 * @returns Type before the scope, or undefined without the conventional form.
 */
function typeOf(title: string) {
  const match = conventional.exec(title)
  return match ? match[1] : undefined
}

/**
 * Check a proposed subject before constructing a Git object.
 * @param title - Proposed title.
 * @throws If the subject violates title constraints.
 */
export function validateTitle(title: string) {
  const type = typeOf(title)
  if (!types.some((t) => t === type) || !wellFormed(title))
    throw Error('Expected type(scope): description, up to 72 characters')
}

/**
 * Point a commit header at the rewritten parents.
 * @param header - Original commit header.
 * @param parents - Mapped parent IDs.
 * @returns Header naming the replacement of each parent.
 */
function remapParents(header: string, parents: ReadonlyMap<string, string>) {
  return header.replace(/^parent (\w+)$/gm, (_, p: string) => {
    const next = parents.get(p)
    if (!next) throw Error('Missing ancestor ' + p)
    return 'parent ' + next
  })
}

/**
 * Read the current title from the first line of a commit message.
 * @param id - Original ID.
 * @param message - Raw message bytes.
 * @returns Title without its line ending.
 * @throws If the first line is not valid UTF-8.
 */
function titleOf(id: string, message: Buffer) {
  const newline = message.indexOf(10)
  const first = message.subarray(0, newline < 0 ? message.length : newline)
  if (!Buffer.from(first.toString()).equals(first))
    throw Error('Invalid UTF-8 title in ' + id)
  return first.toString().replace(/\r$/, '')
}

/**
 * Refuse commits whose bytes cannot change without breaking their meaning.
 * @param id - Original ID.
 * @param header - Original commit header.
 * @throws For a signed, mergetag or non-UTF-8 commit.
 */
function assertRewritable(id: string, header: string) {
  if (
    /^(gpgsig\S*|mergetag) /m.test(header) ||
    /^encoding (?!utf-8$)/im.test(header)
  )
    throw Error(
      'Cannot safely rewrite signed, mergetag or non-UTF8 commit ' + id,
    )
}

/**
 * Compute the object ID Git will assign to replacement commit data.
 * @param id - Original ID, whose length selects the hash algorithm.
 * @param data - Replacement commit object contents.
 * @returns Hexadecimal object ID.
 */
function objectId(id: string, data: Buffer) {
  return createHash(id.length === 40 ? 'sha1' : 'sha256')
    .update('commit ' + String(data.length) + '\0')
    .update(data)
    .digest('hex')
}

/**
 * Rebuild a commit with its new title and remapped parents.
 * @param id - Original ID.
 * @param revision - Raw header and message.
 * @param title - Validated subject.
 * @param parents - Mapped parent IDs.
 * @returns Replacement object data.
 */
function transform(
  id: string,
  revision: Revision,
  title: string,
  parents: ReadonlyMap<string, string>,
) {
  const { header, message } = revision
  const updated = remapParents(header, parents)
  const before = titleOf(id, message)
  if (before === title && header === updated) return { before, next: id }
  assertRewritable(id, header)
  const data = Buffer.concat([
    Buffer.from(updated + '\n\n', 'latin1'),
    Buffer.from(title),
    message.subarray(Buffer.byteLength(before)),
  ])
  return { before, next: objectId(id, data), data }
}

type Pending = { id: string; title: string; next: string }
type Plan = {
  mapping: Map<string, string>
  used: Set<string>
  changes: Change[]
  pending: Pending[]
}

/**
 * Find the report entry for a reachable commit at the same position.
 * @param report - Complete scan report.
 * @param index - Position in history order.
 * @param id - Reachable commit ID.
 * @returns Report entry of the commit.
 * @throws If the report lacks the commit or lists it elsewhere.
 */
function entryFor(report: Report, index: number, id: string) {
  const entry = report.commits[index]
  if (entry?.id !== id) throw Error('Missing or reordered plan entry for ' + id)
  return entry
}

/**
 * Record a title change and a deferred object write when either applies.
 * @param plan - Accumulated mapping, changes and pending writes.
 * @param item - Original ID, proposed title and replacement ID.
 * @param before - Current title.
 */
function record(plan: Plan, item: Pending, before: string) {
  const { id, title, next } = item
  plan.used.add(next)
  plan.mapping.set(id, next)
  if (before !== title) plan.changes.push({ id, before, after: title })
  if (id !== next) plan.pending.push(item)
}

/**
 * Plan the replacement of one commit after its ancestors.
 * @param plan - Accumulated mapping, changes and pending writes.
 * @param id - Original ID.
 * @param title - Proposed title.
 * @param read - Raw commit reader.
 * @throws If the title is invalid or two revisions would become identical.
 */
function planEntry(
  plan: Plan,
  id: string,
  title: string,
  read: (id: string) => Revision,
) {
  validateTitle(title)
  const { before, next } = transform(id, read(id), title, plan.mapping)
  if (plan.used.has(next))
    throw Error(
      'Two revisions would collapse into ' + next + '. Choose distinct titles.',
    )
  record(plan, { id, title, next }, before)
}

/**
 * Rebuild a pending commit and write it when it still matches the plan.
 * @param item - Original ID, proposed title and planned replacement ID.
 * @param revision - Raw header and message read again from Git.
 * @param plan - Accumulated mapping of original to replacement IDs.
 * @param write - Callback writing a raw commit and returning its ID.
 * @returns Whether Git stored the object under the planned ID.
 */
function writePlanned(
  item: Pending,
  revision: Revision,
  plan: Plan,
  write: (data: Buffer) => string,
) {
  const { data, next } = transform(item.id, revision, item.title, plan.mapping)
  const written = data && item.next === next ? write(data) : undefined
  return written === next
}

/**
 * Plan every commit in parent-first order so parents are mapped before children.
 * @param report - Complete scan report.
 * @param ids - Ordered reachable IDs.
 * @param read - Raw commit reader.
 * @returns Mapping, title changes and pending object writes.
 */
function planEntries(
  report: Report,
  ids: readonly string[],
  read: (id: string) => Revision,
) {
  const plan: Plan = {
    mapping: new Map(),
    used: new Set(),
    changes: [],
    pending: [],
  }
  for (const [i, id] of ids.entries())
    planEntry(plan, id, entryFor(report, i, id).title, read)
  return plan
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
  const plan = planEntries(report, ids, read)
  const { mapping, changes } = plan
  const tip = mapping.get(report.head)
  if (!tip) throw Error('Missing rewritten HEAD')
  /**
   * Persist planned objects and compare Git’s IDs with the plan.
   * @param write - Callback writing a raw commit and returning its ID.
   * @throws If writing fails or Git produces an unexpected ID.
   */
  function writeObjects(write: (data: Buffer) => string) {
    for (const item of plan.pending)
      if (!writePlanned(item, read(item.id), plan, write))
        throw Error('Object verification failed for ' + item.id)
  }
  return { tip, changes, mapping: Object.fromEntries(mapping), writeObjects }
}
