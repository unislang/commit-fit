/** @file Run large role queries off the UI thread, cancel stale work and fall back locally. */
import type { Commit, Report, View } from '@commit-fit/domain'
import {
  roleQuery,
  type FileScope,
  type RoleResult,
} from '@commit-fit/reporting'
import { packed } from '../history.js'
import type { PackedCommit, RoleMessage } from './role-worker.js'
declare const __ROLE_WORKER__: string
export type RolePort = Pick<Worker, 'terminate' | 'onmessage' | 'onerror'> & {
  postMessage: (message: RoleMessage) => void
}

/**
 * Start a self-contained worker, revoking the reference after construction.
 * @returns A dedicated worker or null outside supported browsers.
 * @throws If local browser policy prevents worker construction.
 */
export function openWorker(): RolePort | null {
  if (typeof Worker === 'undefined' || typeof __ROLE_WORKER__ === 'undefined')
    return null
  const url = URL.createObjectURL(
    new Blob([__ROLE_WORKER__], { type: 'text/javascript' }),
  )
  try {
    return new Worker(url)
  } finally {
    URL.revokeObjectURL(url)
  }
}

type Batch = { rows: PackedCommit[]; paths: number }
const fileLimit = 1000
const rowLimit = 256

/**
 * Emit the pending revisions, if any, and start an empty batch.
 * @param batch - Revisions accumulated for the next message.
 * @returns At most one append message.
 */
function* flush(batch: Batch): Generator<RoleMessage> {
  if (!batch.rows.length) return
  yield { kind: 'append', rows: batch.rows }
  batch.rows = []
  batch.paths = 0
}

/**
 * Decide whether another revision would exceed either transfer limit.
 * @param batch - Revisions accumulated for the next message.
 * @param incoming - Number of file changes in the next revision.
 * @returns Whether the pending batch must be sent first.
 */
function full(batch: Batch, incoming: number) {
  return batch.rows.length === rowLimit || batch.paths + incoming > fileLimit
}

/**
 * Send an oversized revision immediately, followed by the rest of its file list in slices.
 * @param batch - Batch ending with the oversized revision.
 * @param revision - Revision whose file list exceeds one message.
 * @returns The pending batch and each file continuation.
 */
function* overflow(batch: Batch, revision: Commit): Generator<RoleMessage> {
  const { files, id } = revision
  yield* flush(batch)
  for (let start = fileLimit; start < files.length; start += fileLimit)
    yield {
      kind: 'files',
      id,
      files: files.slice(start, start + fileLimit).map(packed),
    }
}

/**
 * Add one revision to the pending batch, emitting any messages that become due.
 * @param batch - Revisions accumulated for the next message.
 * @param revision - Next revision in report order.
 * @returns Messages completed by this revision.
 */
function* add(batch: Batch, revision: Commit): Generator<RoleMessage> {
  const { files } = revision
  if (full(batch, files.length)) yield* flush(batch)
  batch.rows.push({ ...revision, files: files.slice(0, fileLimit).map(packed) })
  batch.paths += files.length
  if (files.length > fileLimit) yield* overflow(batch, revision)
}

/**
 * Partition revisions and oversized file lists without evaluating deferred diff ranges.
 * @param commits - Immutable repository history.
 * @returns Ordered messages of at most 256 commits and 1,000 file changes each.
 */
function* batches(commits: Commit[]): Generator<RoleMessage> {
  const batch: Batch = { rows: [], paths: 0 }
  for (const revision of commits) yield* add(batch, revision)
  yield* flush(batch)
}
/**
 * Yield between transfers so that role changes can cancel a large snapshot.
 * @param port - Worker for this report.
 * @param report - Immutable repository data.
 * @param finish - Issue the original query after initialization.
 * @param failed - Fall back when cloning fails in a later batch.
 * @returns A cancellation callback for any pending batch.
 */
function transfer(
  port: RolePort,
  report: Report,
  finish: () => void,
  failed: () => void,
) {
  const {
    repo,
    head,
    generated,
    provider,
    profiles,
    reporting,
    evidence,
    experiments,
    revisions,
  } = report
  port.postMessage({
    kind: 'open',
    report: {
      repo,
      head,
      generated,
      provider,
      profiles,
      reporting,
      evidence,
      experiments,
      revisions,
      commits: [],
    },
  })
  const queue = batches(report.commits)
  let timer: number | undefined
  /** Send a bounded slice and schedule the next slice when necessary. */
  function send() {
    try {
      const next = queue.next()
      if (next.done) {
        finish()
        return
      }
      port.postMessage(next.value)
      timer = window.setTimeout(send, 0)
    } catch {
      failed()
    }
  }
  send()
  return () => {
    window.clearTimeout(timer)
  }
}

type Request = {
  rows: Commit[]
  view: View
  publish: (result: RoleResult) => void
  scope?: FileScope | undefined
}
type State = {
  worker: RolePort | null
  local: ReturnType<typeof roleQuery> | undefined
  stop: (() => void) | undefined
  active: number
  pending: boolean
}

/**
 * Stop a pending transfer and terminate its worker.
 * @param stop - Cancellation for a scheduled batch, if any.
 * @param worker - Worker holding a partial or busy index, if any.
 */
function halt(stop: (() => void) | undefined, worker: RolePort | null) {
  stop?.()
  worker?.terminate()
}

/**
 * Release in-flight work. An idle worker can reuse the existing index.
 * @param state - Worker, request counter and pending flag for one report.
 */
function release(state: State) {
  if (!state.pending) return
  state.active++
  state.pending = false
  halt(state.stop, state.worker)
  state.worker = null
  state.stop = undefined
}

/**
 * Reuse the same query implementation for small or restricted reports.
 * @param state - Holder of the lazily built local query.
 * @param report - Immutable report.
 * @param request - Selection, view, scope and subscriber.
 */
function fallback(state: State, report: Report, request: Request) {
  state.local ??= roleQuery(report)
  request.publish(state.local(request.rows, request.view, request.scope))
}

/**
 * Abandon the worker and answer on the UI thread instead.
 * @param state - Worker and local query state for one report.
 * @param report - Immutable report.
 * @param request - Selection, view, scope and subscriber.
 */
function recover(state: State, report: Report, request: Request) {
  release(state)
  fallback(state, report, request)
}

/**
 * Check that a reply or error belongs to the newest, unfinished request.
 * @param state - Request counter and pending flag.
 * @param id - Sequence number of the request being answered.
 * @returns Whether the request is still awaited.
 */
function awaited(state: State, id: number) {
  return id === state.active && state.pending
}

/**
 * Decide whether a report warrants indexing off the UI thread.
 * @param report - Immutable report.
 * @returns Whether the history is long or contains a very wide commit.
 */
function sizable(report: Report) {
  return (
    report.commits.length >= 500 ||
    report.commits.some((c) => c.files.length > fileLimit)
  )
}

/**
 * Decide whether to answer on the UI thread without consulting a worker.
 * @param state - Holder of the local query built after an earlier fallback.
 * @param large - Whether the report warrants a worker.
 * @returns Whether the report is small or a local index already exists.
 */
function inline(state: State, large: boolean) {
  return !large || state.local !== undefined
}

/**
 * Open the worker on first use and keep it for later requests.
 * @param state - Holder of the retained worker.
 * @param create - Worker factory.
 * @returns The retained worker, or null where workers are unavailable.
 * @throws If local browser policy prevents worker construction.
 */
function connect(state: State, create: () => RolePort | null) {
  state.worker ??= create()
  return state.worker
}

/**
 * Publish the worker's reply only while its request is current.
 * @param state - Request counter and pending flag.
 * @param id - Sequence number of the request being answered.
 * @param request - Subscriber for the projection.
 * @returns A message handler for the worker.
 */
function receiver(state: State, id: number, request: Request) {
  return (event: MessageEvent<RoleResult>) => {
    if (!awaited(state, id)) return
    state.pending = false
    state.stop = undefined
    request.publish(event.data)
  }
}

/**
 * Query the worker, transferring the history first when it was just opened.
 * @param state - Worker and request state for one report.
 * @param report - Immutable report.
 * @param create - Worker factory.
 * @param request - Selection, view, scope and subscriber.
 * @throws If the worker cannot be created or rejects the first message.
 */
function dispatch(
  state: State,
  report: Report,
  create: () => RolePort | null,
  request: Request,
) {
  const id = ++state.active
  const initial = !state.worker
  state.pending = true
  const port = connect(state, create)
  if (!port) {
    recover(state, report, request)
    return
  }
  port.onmessage = receiver(state, id, request)
  /** Ignore late errors after cancellation or a completed request. */
  const failed = () => {
    if (awaited(state, id)) recover(state, report, request)
  }
  port.onerror = failed
  /** Send the selection without repeating the repository. */
  const ask = () => {
    const { rows, view, scope } = request
    port.postMessage({ kind: 'read', ids: rows.map((c) => c.id), view, scope })
  }
  if (initial) state.stop = transfer(port, report, ask, failed)
  else ask()
}

/**
 * Retain one completed worker per report and terminate it when work is superseded.
 * @param report - Immutable report.
 * @param create - Worker factory, injectable for offline environments.
 * @returns A reader and a cancellation operation.
 */
export function roleClient(
  report: Report,
  create: () => RolePort | null = openWorker,
) {
  const state: State = {
    worker: null,
    local: undefined,
    stop: undefined,
    active: 0,
    pending: false,
  }
  const large = sizable(report)
  /** Release in-flight work. An idle worker can reuse the existing index. */
  function cancel() {
    release(state)
  }
  /**
   * Publish only the current request, with a synchronous fallback if workers are blocked.
   * @param rows - Selected revisions in report order.
   * @param view - Requested view.
   * @param publish - Called with a complete, current projection.
   * @param scope - Project and language restrictions for file-based panels.
   */
  function read(
    rows: Commit[],
    view: View,
    publish: (result: RoleResult) => void,
    scope?: FileScope,
  ) {
    const request: Request = { rows, view, publish, scope }
    release(state)
    if (inline(state, large)) {
      fallback(state, report, request)
      return
    }
    try {
      dispatch(state, report, create, request)
    } catch {
      recover(state, report, request)
    }
  }
  return { read, cancel }
}
