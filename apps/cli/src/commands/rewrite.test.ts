/** @file Test rewrite preview and branch output. */

import {
  afterAll,
  describe,
  beforeEach,
  afterEach,
  it,
  vi,
  expect,
} from 'vitest'
import { Command } from 'commander'

describe('rewrite.ts', async () => {
  const save = vi.fn()

  vi.doMock('../report-store.js', () => ({
    /**
     * Provide an in-memory scan for rewriting.
     * @returns Report fixture.
     */
    load: () => ({}),
    save,
  }))

  vi.doMock('@commit-fit/git', () => ({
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

  const { registerRewrite } = await import('./rewrite.js')

  afterAll(() => {
    vi.doUnmock('../report-store.js')
    vi.doUnmock('@commit-fit/git')
    vi.resetModules()
  })

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('registerRewrite', () => {
    it('should publish a mapping only for a requested branch', async () => {
      const log = vi.spyOn(console, 'log').mockImplementation(() => {})
      for (const args of [[], ['--branch', 'ready']]) {
        const cli = new Command().option('--out <dir>', 'out', 'reports')
        registerRewrite(cli)
        await cli.parseAsync(['rewrite', ...args], { from: 'user' })
      }
      expect(log).toHaveBeenCalledTimes(4)
      expect(log).toHaveBeenCalledWith('abc old → new')
      expect(save).toHaveBeenCalledExactlyOnceWith(
        'reports',
        'mapping.json',
        expect.stringContaining('def'),
      )
    })
  })
})
