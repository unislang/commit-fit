/** @file Test rewrite preview and branch output. */

import { test, expect, vi } from 'vitest'
import { Command } from 'commander'
import { registerRewrite } from './rewrite.js'
const save = vi.hoisted(() => vi.fn())
vi.mock('../report-store.js', () => ({
  /**
   * Provide an in-memory scan for rewriting.
   * @returns Report fixture.
   */
  load: () => ({}),
  save,
}))
vi.mock('@commit-fit/git', () => ({
  /**
   * Substitute a local rewrite adapter.
   * @returns Fake Git operations.
   */
  repository: () => ({
    /**
     * Describe one proposed rewrite.
     * @returns Change list and ID mapping.
     */
    rewrite: () => ({
      changes: [{ id: 'abc', before: 'old', after: 'new' }],
      mapping: { abc: 'def' },
    }),
  }),
}))
test('only a requested branch produces a mapping', async () => {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {})
  for (const args of [[], ['--branch', 'ready']]) {
    const cli = new Command().option('--out <dir>', 'out', 'reports')
    registerRewrite(cli)
    await cli.parseAsync(['rewrite', ...args], { from: 'user' })
  }
  expect(log).toHaveBeenCalledWith('abc', 'old', '→', 'new')
  expect(save).toHaveBeenCalledTimes(1)
  expect(save).toHaveBeenCalledWith(
    'reports',
    'mapping.json',
    expect.stringContaining('def'),
  )
})
