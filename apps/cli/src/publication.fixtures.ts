/** @file Share publication stand-ins and exit status restoration between command suites. */

import { vi } from 'vitest'

/** Part of a test context that schedules cleanup after the case. */
interface Disposer {
  onTestFinished: (cleanup: () => void) => void
}

/**
 * Replace report persistence while keeping the rest of the store.
 * @param load - Loader of the original store module.
 * @returns The store exports with silent `save` and `saveBundle`.
 * @throws If the original module cannot be loaded.
 */
export async function silentStore<Store extends object>(
  load: () => Promise<Store>,
) {
  return { ...(await load()), save: vi.fn(), saveBundle: vi.fn() }
}

/**
 * Replace the dashboard renderer with a fixed page.
 * @returns Dashboard exports whose renderer returns a marker document.
 */
export function fixedDashboard() {
  return { dashboard: vi.fn(() => '<html>fixture</html>') }
}

/**
 * Remember the process exit status and restore it when the test finishes.
 * @param t - Test context that schedules the restoration.
 * @returns Exit status in effect before the case.
 */
export function keepExitCode(t: Disposer) {
  const before = process.exitCode
  t.onTestFinished(() => {
    process.exitCode = before
  })
  return before
}
