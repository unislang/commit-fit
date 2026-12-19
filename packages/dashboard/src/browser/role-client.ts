/** @file Run large role queries off the UI thread, cancel stale work and fall back locally. */
import type { Commit, Report, View } from '@commit-fit/domain'
import {
  roleQuery,
  type FileScope,
  type RoleResult,
} from '@commit-fit/reporting'
import { packed } from '../history.js'
import type { RoleMessage } from './role-worker.js'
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

/**
 * Partition revisions and oversized file lists without evaluating deferred diff ranges.
 * @param commits - Immutable repository history.
 * @returns Ordered messages of at most 256 commits and 1,000 file changes each.
 */
function* batches(commits: Commit[]): Generator<RoleMessage> {
  const limit = 1000
  let rows: Extract<RoleMessage, { kind: 'append' }>['rows'] = []
  let paths = 0
  for (const revision of commits) {
    const { files, id } = revision
    if (rows.length && (rows.length === 256 || paths + files.length > limit)) {
      yield { kind: 'append', rows }
      rows = []
      paths = 0
    }
    rows.push({ ...revision, files: files.slice(0, limit).map(packed) })
    paths += files.length
    if (files.length <= limit) continue
    yield { kind: 'append', rows }
    rows = []
    paths = 0
    for (let start = limit; start < files.length; start += limit)
      yield {
        kind: 'files',
        id,
        files: files.slice(start, start + limit).map(packed),
      }
  }
  if (rows.length) yield { kind: 'append', rows }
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
  let worker: RolePort | null = null
  let local: ReturnType<typeof roleQuery> | undefined
  let stop: (() => void) | undefined
  let active = 0
  let pending = false
  const large =
    report.commits.length >= 500 ||
    report.commits.some((c) => c.files.length > 1000)
  /** Release in-flight work. An idle worker can reuse the existing index. */
  function cancel() {
    if (!pending) return
    active++
    pending = false
    stop?.()
    worker?.terminate()
    worker = null
    stop = undefined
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
    cancel()
    /** Reuse the same query implementation for small or restricted reports. */
    function fallback() {
      local ??= roleQuery(report)
      publish(local(rows, view, scope))
    }
    if (!large || local) {
      fallback()
      return
    }
    const request = ++active
    const initial = !worker
    pending = true
    try {
      worker ??= create()
      const port = worker
      if (!port) {
        cancel()
        fallback()
        return
      }
      port.onmessage = (event: MessageEvent<RoleResult>) => {
        if (request !== active || !pending) return
        pending = false
        stop = undefined
        publish(event.data)
      }
      /** Ignore late errors after cancellation or a completed request. */
      const failed = () => {
        if (request !== active || !pending) return
        cancel()
        fallback()
      }
      port.onerror = failed
      /** Send the selection without repeating the repository. */
      const ask = () => {
        port.postMessage({
          kind: 'read',
          ids: rows.map((c) => c.id),
          view,
          scope,
        })
      }
      if (initial) stop = transfer(port, report, ask, failed)
      else ask()
    } catch {
      cancel()
      fallback()
    }
  }
  return { read, cancel }
}
