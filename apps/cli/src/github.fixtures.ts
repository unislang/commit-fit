/** @file Share GitHub throttling inputs and the mocked clone transport between suites. */

import { vi } from 'vitest'
import { githubSchema } from '@commit-fit/domain'

/** Enterprise host settings that authenticate through a custom executable. */
export const enterprise = githubSchema.parse({
  auth: 'oauth',
  executable: 'my-gh',
  hostname: 'example.org',
})

/** Result of a Git transport that the host rejected for exceeding its rate limit. */
export const throttled = {
  status: 1,
  stderr: 'fatal: private: The requested URL returned error: 429',
}

/**
 * Build the response headers of an exhausted primary rate limit.
 * @param now - Current time in milliseconds since the epoch.
 * @returns Headers that reset the quota thirty seconds later.
 */
export function exhausted(now: number) {
  return {
    'x-ratelimit-remaining': '0',
    'x-ratelimit-reset': String(Math.ceil(now / 1000) + 30),
  }
}

/**
 * Load the clone transport with its Git subprocess replaced.
 * @param spawnSync - Stand-in for the synchronous process launcher.
 * @returns The transport factory bound to the stand-in.
 * @throws If the module cannot be imported.
 */
export async function mockedTransport(spawnSync: () => unknown) {
  vi.doMock('node:child_process', () => ({ spawnSync }))
  const { cloneTransport } = await import('./github-clone.js')
  return cloneTransport
}

/**
 * Stop replacing the Git subprocess and forget the modules bound to it.
 */
export function restoreTransport() {
  vi.doUnmock('node:child_process')
  vi.resetModules()
}
