/** @file Build a worker-local index in ordered batches and answer view requests by commit ID. */
import type { Commit, Report, View } from '@commit-fit/domain'
import { fileReader, type PackedFile } from '../history.js'
import { roleQuery, type FileScope } from '@commit-fit/reporting'
/** A commit whose file list is packed for transfer to the worker. */
export type PackedCommit = Omit<Commit, 'files'> & { files: PackedFile[] }
export type RoleMessage =
  | { kind: 'open'; report: Report }
  | {
      kind: 'append'
      rows: PackedCommit[]
    }
  | { kind: 'files'; id: string; files: PackedFile[] }
  | { kind: 'read'; ids: string[]; view: View; scope?: FileScope | undefined }

type Restore = ReturnType<typeof fileReader>
type Index = { restore: Restore; byId: Map<string, Commit> }
type Continuation = Extract<RoleMessage, { kind: 'files' }>

/**
 * Add a later slice of files to the most recently appended revision.
 * @param data - Worker-owned report.
 * @param message - Continuation naming the revision it extends.
 * @param restore - Reader that restores lazy access to transferred files.
 * @throws If the continuation does not follow its own revision.
 */
function continueFiles(data: Report, message: Continuation, restore: Restore) {
  const current = data.commits.at(-1)
  if (current?.id !== message.id) throw Error('Unexpected file continuation')
  current.files.push(...message.files.map(restore))
}

/**
 * Add ordered revisions to the report and to the lookup by ID.
 * @param data - Worker-owned report.
 * @param rows - Packed revisions in report order.
 * @param index - File reader and revision lookup for this report.
 * @throws If a revision ID is repeated.
 */
function appendRows(data: Report, rows: PackedCommit[], index: Index) {
  for (const row of rows) {
    if (index.byId.has(row.id)) throw Error('Duplicate revision')
    const revision = { ...row, files: row.files.map(index.restore) }
    index.byId.set(row.id, revision)
    data.commits.push(revision)
  }
}

/**
 * Extend the unsealed history with a batch or continuation.
 * @param data - Worker-owned report.
 * @param message - Ordered rows or a continuation of the last row.
 * @param index - File reader and revision lookup for this report.
 * @throws If files arrive out of order or a revision ID is repeated.
 */
function append(
  data: Report,
  message: Extract<RoleMessage, { kind: 'files' | 'append' }>,
  index: Index,
) {
  if (message.kind === 'files') continueFiles(data, message, index.restore)
  else appendRows(data, message.rows, index)
}

/**
 * Accept the report metadata once.
 * @param data - Snapshot received earlier, if any.
 * @param report - Newly received report without its history.
 * @returns The report that becomes the worker's snapshot.
 * @throws If a snapshot was already opened.
 */
function opened(data: Report | undefined, report: Report) {
  if (data) throw Error('Duplicate role snapshot')
  return report
}

/**
 * Require the report metadata before any history or query.
 * @param data - Snapshot received earlier, if any.
 * @returns The opened snapshot.
 * @throws If no snapshot was opened.
 */
function snapshot(data: Report | undefined) {
  if (!data) throw Error('Missing role snapshot')
  return data
}

/**
 * Refuse further history once the first query has indexed the snapshot.
 * @param query - Query built from the completed history, if any.
 * @throws If the snapshot is already sealed.
 */
function unsealed(query: unknown) {
  if (query) throw Error('Snapshot already sealed')
}

/**
 * Resolve a requested revision from the completed index.
 * @param byId - Revisions received so far.
 * @param id - Requested revision ID.
 * @returns The matching revision.
 * @throws If the revision was never appended.
 */
function revision(byId: Map<string, Commit>, id: string) {
  const row = byId.get(id)
  if (!row) throw Error('Unknown revision')
  return row
}

/**
 * Create an isolated reader for one report. The sender owns cancellation and terminates
 * the worker when a new selection supersedes an outstanding computation.
 * @returns A handler accepting ordered incremental blocks, followed by role queries.
 */
export function roleReader() {
  let data: Report | undefined
  let query: ReturnType<typeof roleQuery> | undefined
  const byId = new Map<string, Commit>()
  const index: Index = { restore: fileReader(), byId }
  /**
   * Seal the snapshot on first use and project the requested revisions.
   * @param current - Opened report with its complete history.
   * @param message - Selection, view and optional file scope.
   * @returns Materialized role results.
   * @throws For unknown revisions.
   */
  function answer(
    current: Report,
    message: Extract<RoleMessage, { kind: 'read' }>,
  ) {
    query ??= roleQuery(current, byId)
    return query(
      message.ids.map((id) => revision(byId, id)),
      message.view,
      message.scope,
    )
  }
  /**
   * Receive a snapshot fragment or read a projection from the completed index.
   * @param message - Discriminated worker request.
   * @returns Materialized role results only for read requests.
   * @throws For missing report metadata, invalid block order or unknown revisions.
   */
  return (message: RoleMessage) => {
    if (message.kind === 'open') {
      data = opened(data, message.report)
      return undefined
    }
    const current = snapshot(data)
    if (message.kind === 'read') return answer(current, message)
    unsealed(query)
    append(current, message, index)
    return undefined
  }
}
