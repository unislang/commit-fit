// @vitest-environment jsdom
/** @file Test cancellation during transfer, stale worker replies, cache reuse and limited browser support. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { roleClient, openWorker, type RolePort } from './role-client.js'
import { type Report, type View } from '@commit-fit/domain'
import { analyze } from '@commit-fit/analysis'
import { ok as assertFixture } from 'node:assert/strict'

describe('role-client.ts', () => {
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

  /**
   * Deliver a worker reply to the client's current message handler.
   * @param target - Test port whose handler receives the reply.
   * @param data - Projection carried by the reply.
   * @throws If the client has not subscribed to messages.
   */
  function reply(target: RolePort, data?: unknown) {
    assertFixture(target.onmessage, 'missing message handler')
    target.onmessage.call(
      vi.fn<() => Worker>()(),
      new MessageEvent('message', { data }),
    )
  }

  /**
   * Report a worker failure to the client's current error handler.
   * @param target - Test port whose handler receives the failure.
   * @throws If the client has not subscribed to errors.
   */
  function fail(target: RolePort) {
    assertFixture(target.onerror, 'missing error handler')
    target.onerror.call(vi.fn<() => Worker>()(), new ErrorEvent('error'))
  }

  beforeEach(vi.clearAllMocks)

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  afterEach(vi.restoreAllMocks)

  describe('roleClient', () => {
    it('should cancel transfers, reject stale callbacks and reuse only finished indexes', () => {
      vi.useFakeTimers()
      const first = port(),
        second = port(),
        publish = vi.fn()
      const factory = vi.fn().mockReturnValueOnce(first).mockReturnValue(second)
      const client = roleClient(report, factory)
      client.read(commits, view, publish)
      client.read(commits.slice(2), view, publish)
      vi.runAllTimers()
      expect(first.terminate).toHaveBeenCalledExactlyOnceWith()
      expect(first.postMessage).toHaveBeenCalledTimes(2)
      expect(first.postMessage).toHaveBeenNthCalledWith(1, {
        kind: 'open',
        report: { ...report, commits: [] },
      })
      expect(second.postMessage).toHaveBeenCalledTimes(5)
      expect(second.postMessage).toHaveBeenLastCalledWith(
        expect.objectContaining({
          kind: 'read',
          view,
          ids: commits.slice(2).map((c) => c.id),
        }),
      )
      reply(first)
      fail(first)
      expect(publish).toHaveBeenCalledTimes(0)
      reply(second, 'ready')
      expect(publish).toHaveBeenCalledExactlyOnceWith('ready')
      client.read([], view, publish)
      expect(second.postMessage).toHaveBeenCalledTimes(6)
      expect(second.postMessage).toHaveBeenLastCalledWith(
        expect.objectContaining({ kind: 'read', view, ids: [] }),
      )
      fail(second)
      expect(second.terminate).toHaveBeenCalledExactlyOnceWith()
      expect(publish).toHaveBeenCalledTimes(2)
      expect(publish).toHaveBeenCalledWith(
        expect.objectContaining({ nonMerge: 0 }),
      )
      client.read([], view, publish)
      expect(factory).toHaveBeenCalledTimes(2)
      expect(factory).toHaveBeenCalledWith()
    })
    it('should move wide single commits to a worker and allow immediate cancellation', () => {
      vi.useFakeTimers()
      const source = commits[0]
      assertFixture(source, 'No fixture')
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
      expect(worker.terminate).toHaveBeenCalledExactlyOnceWith()
      const publish = vi.fn()
      const fault = port()
      fault.postMessage = (message) => {
        assertFixture(!(message.kind === 'files'), 'transfer failed')
      }
      roleClient({ ...report, commits: [source, wide] }, () => fault).read(
        [wide],
        view,
        publish,
      )
      vi.runAllTimers()
      expect(fault.terminate).toHaveBeenCalledExactlyOnceWith()
      expect(publish).toHaveBeenCalledExactlyOnceWith(expect.any(Object))
    })
  })

  describe('openWorker', () => {
    it('should handle blocked worker creation and clean up blob URLs', () => {
      expect(openWorker()).toBeNull()
      const publish = vi.fn()
      roleClient(report, () => null).read([], view, publish)
      roleClient(report, () => {
        throw Error('blocked')
      }).read([], view, publish)
      expect(publish).toHaveBeenCalledTimes(2)
      expect(publish).toHaveBeenCalledWith(
        expect.objectContaining({ nonMerge: 0 }),
      )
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
      expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:local')
    })
  })
})
