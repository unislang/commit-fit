/** @file Test CLI bundling and asset installation. */

import { test, expect, vi } from 'vitest'
import { build } from 'esbuild'
import { copyFileSync, chmodSync } from 'node:fs'
vi.mock('esbuild', () => ({ build: vi.fn() }))
vi.mock('node:fs', () => ({
  /**
   * Supply the fixture package manifest.
   * @returns Serialized dependency metadata.
   */
  readFileSync: () => JSON.stringify({ dependencies: { commander: '14' } }),
  copyFileSync: vi.fn(),
  chmodSync: vi.fn(),
}))
test('bundles local code and ships an executable and dashboard', async () => {
  await import('./build.js')
  expect(build).toHaveBeenCalledWith(
    expect.objectContaining({ external: ['commander'], bundle: true }),
  )
  expect(copyFileSync).toHaveBeenCalledWith(
    expect.any(URL),
    'dist/dashboard.html',
  )
  expect(chmodSync).toHaveBeenCalledWith('dist/index.js', 0o755)
})
