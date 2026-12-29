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

/**
 * Create an isolated reader for one report. The sender owns cancellation and terminates
 * the worker when a new selection supersedes an outstanding computation.
 * @returns A handler accepting ordered incremental blocks, followed by role queries.
 */
export function roleReader() {
  let data: Report | undefined
  let query: ReturnType<typeof roleQuery> | undefined
  const restore = fileReader()
  const byId = new Map<string, Commit>()
  /**
   * Extend the unsealed history with a batch or continuation.
   * @param data - Worker-owned report.
   * @param message - Ordered rows or a continuation of the last row.
   * @throws If files arrive out of order or a revision ID is repeated.
   */
  function append(
    data: Report,
    message: Extract<RoleMessage, { kind: 'files' | 'append' }>,
  ) {
    if (message.kind === 'files') {
      const current = data.commits.at(-1)
      if (current?.id !== message.id)
        throw Error('Unexpected file continuation')
      current.files.push(...message.files.map(restore))
      return
    }

    for (const row of message.rows) {
      if (byId.has(row.id)) throw Error('Duplicate revision')
      const revision = { ...row, files: row.files.map(restore) }
      byId.set(row.id, revision)
      data.commits.push(revision)
    }
  }
  /**
   * Receive a snapshot fragment or read a projection from the completed index.
   * @param message - Discriminated worker request.
   * @returns Materialized role results only for read requests.
   * @throws For missing report metadata, invalid block order or unknown revisions.
   */
  return (message: RoleMessage) => {
    if (message.kind === 'open') {
      if (data) throw Error('Duplicate role snapshot')
      data = message.report
      return undefined
    }
    if (!data) throw Error('Missing role snapshot')
    if (message.kind !== 'read') {
      if (query) throw Error('Snapshot already sealed')
      append(data, message)
      return undefined
    }
    query ??= roleQuery(data, byId)
    return query(
      message.ids.map((id) => {
        const row = byId.get(id)
        if (!row) throw Error('Unknown revision')
        return row
      }),
      message.view,
      message.scope,
    )
  }
}
