// @vitest-environment jsdom
/** @file The worker entry only publishes completed requests. */
import { expect, test, vi } from 'vitest'
import type { RoleMessage } from './role-worker.js'
test('only replies after a view has been requested', async () => {
  const send = vi
    .spyOn(globalThis, 'postMessage')
    .mockImplementation(() => undefined)
  const old = globalThis.onmessage
  try {
    await import('./role-entry.js')
    const messages: RoleMessage[] = [
      {
        kind: 'open',
        report: {
          repo: 'demo',
          head: 'id',
          generated: 'now',
          provider: 'local',
          profiles: [],
          commits: [],
        },
      },
      {
        kind: 'read',
        ids: [],
        view: { name: 'test', description: '', panels: ['work'] },
      },
    ]
    for (const data of messages)
      globalThis.onmessage?.call(window, new MessageEvent('message', { data }))
    expect(send).toHaveBeenCalledTimes(1)
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ nonMerge: 0 }))
  } finally {
    globalThis.onmessage = old
  }
})
