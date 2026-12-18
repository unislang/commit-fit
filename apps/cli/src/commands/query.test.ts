/** @file Test query filters and display formats. */

import { test, expect, vi } from 'vitest'
import { Command } from 'commander'
import { registerQuery } from './query.js'
vi.mock('../report-store.js', () => ({
  /**
   * Provide a commit without alerts.
   * @returns Unflagged report fixture.
   */
  load: () => ({ commits: [{ findings: [] }] }),
}))
test('empty query supports JSON and alert filtering', async () => {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {})
  const cli = new Command()
  registerQuery(cli)
  await cli.parseAsync(['query', '--alerts', '--json'], { from: 'user' })
  expect(log).toHaveBeenCalledWith('[]')
})
test('formatted queries include finding names', async () => {
  vi.resetModules()
  vi.doMock('../report-store.js', () => ({
    /**
     * Provide a named rule for display assertions.
     * @returns Flagged report fixture.
     */
    load: () => ({
      commits: [
        {
          id: 'def',
          date: '2026-01-02',
          name: 'Sam',
          title: 'docs(x): help',
          findings: [{ rule: 'Help' }],
        },
        {
          id: 'abc',
          complexity: { before: 1, after: 2, delta: 1 },
          date: '2026-01-01',
          name: 'Alex',
          title: 'feat(x): new',
          tags: ['Node manifest'],
          findings: [{ rule: 'Check' }],
        },
      ],
    }),
  }))
  const { registerQuery: register } = await import('./query.js')
  const cli = new Command()
  register(cli)
  const log = vi.spyOn(console, 'log').mockImplementation(() => {})
  await cli.parseAsync(['query', '--alerts'], { from: 'user' })
  expect(log).toHaveBeenCalledWith(expect.stringContaining('Check'))
  log.mockClear()
  await cli.parseAsync(['query', '--tag', 'Node manifest'], { from: 'user' })
  expect(log).toHaveBeenCalledTimes(1)
  expect(log).toHaveBeenCalledWith(expect.stringContaining('[Node manifest]'))
})
