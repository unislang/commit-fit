// @vitest-environment jsdom
/** @file Test cancellation during transfer, stale worker replies, cache reuse and limited browser support. */
import { afterEach, test, vi, expect } from 'vitest'
import { roleClient, openWorker, type RolePort } from './role-client.js'
import { type Report, type View } from '@commit-fit/domain'
import { analyze } from '@commit-fit/analysis'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
const commits = Array.from({ length: 513 }, (_, i) =>
  analyze({
    id: String(i),
    parents: [],
    subject: 'fix',
    message: '',
    name: 'dev',
    email: '',
    date: 'today',
    files: [],
    diff: '',
  }),
)
const report: Report = {
  repo: 'test',
  head: 'a',
  provider: 'offline',
  generated: 'today',
  commits,
  profiles: [],
}
const view: View = { name: 'one', description: '', panels: ['work'] }

/**
 * Track worker lifetime without running another thread.
 * @returns A test port.
 */
function port(): RolePort {
  return {
    postMessage: vi.fn(),
    terminate: vi.fn(),
    onmessage: null,
    onerror: null,
  }
}
test('cancels transfers, rejects stale callbacks and reuses only finished indexes', () => {
  vi.useFakeTimers()
  const first = port(),
    second = port(),
    publish = vi.fn()
  const factory = vi.fn().mockReturnValueOnce(first).mockReturnValue(second)
  const client = roleClient(report, factory)
  client.read(commits, view, publish)
  client.read(commits.slice(2), view, publish)
  vi.runAllTimers()
  expect(first.terminate).toHaveBeenCalledOnce()
  expect(first.postMessage).toHaveBeenCalledTimes(2)
  expect(second.postMessage).toHaveBeenCalledTimes(5)
  const worker = vi.fn<() => Worker>()()
  first.onmessage?.call(worker, new MessageEvent('message'))
  first.onerror?.call(worker, new ErrorEvent('error'))
  expect(publish).not.toHaveBeenCalled()
  second.onmessage?.call(worker, new MessageEvent('message', { data: 'ready' }))
  expect(publish).toHaveBeenCalledWith('ready')
  client.read([], view, publish)
  expect(second.postMessage).toHaveBeenCalledTimes(6)
  second.onerror?.call(worker, new ErrorEvent('error'))
  expect(second.terminate).toHaveBeenCalledOnce()
  expect(publish).toHaveBeenCalledWith(expect.objectContaining({ nonMerge: 0 }))
  client.read([], view, publish)
  expect(factory).toHaveBeenCalledTimes(2)
})
test('handles blocked worker creation and cleans up blob URLs', () => {
  expect(openWorker()).toBeNull()
  const publish = vi.fn()
  roleClient(report, () => null).read([], view, publish)
  roleClient(report, () => {
    throw Error('blocked')
  }).read([], view, publish)
  expect(publish).toHaveBeenCalledTimes(2)
  const revoke = vi.fn()
  vi.stubGlobal('URL', {
    createObjectURL: vi.fn().mockReturnValue('blob:local'),
    revokeObjectURL: revoke,
  })
  vi.stubGlobal(
    'Worker',
    class {
      readonly active = true
    },
  )
  expect(openWorker()).toBeNull()
  vi.stubGlobal('__ROLE_WORKER__', 'test')
  expect(openWorker()).toBeTruthy()
  expect(revoke).toHaveBeenCalledWith('blob:local')
})
test('moves wide single commits to a worker and allows immediate cancellation', () => {
  vi.useFakeTimers()
  const source = commits[0]
  if (!source) throw Error('No fixture')
  const worker = port()
  const wide = {
    ...source,
    files: Array.from({ length: 1001 }, () => ({
      path: 'a',
      added: 1,
      deleted: 1,
      binary: false,
      folder: '.',
      area: 'src',
      ranges: [],
    })),
  }
  const client = roleClient({ ...report, commits: [wide] }, () => worker)
  client.read([wide], view, vi.fn())
  expect(worker.postMessage).toHaveBeenCalledTimes(2)
  vi.runAllTimers()
  expect(worker.postMessage).toHaveBeenNthCalledWith(
    3,
    expect.objectContaining({
      kind: 'files',
      id: source.id,
      files: [wide.files[1000]],
    }),
  )
  client.cancel()
  expect(worker.terminate).toHaveBeenCalledOnce()
  const publish = vi.fn()
  const fault = port()
  fault.postMessage = (message) => {
    if (message.kind === 'files') throw Error('transfer failed')
  }
  roleClient({ ...report, commits: [source, wide] }, () => fault).read(
    [wide],
    view,
    publish,
  )
  vi.runAllTimers()
  expect(fault.terminate).toHaveBeenCalledOnce()
  expect(publish).toHaveBeenCalledOnce()
})
