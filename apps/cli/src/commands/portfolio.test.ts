/** @file Test portfolio commands and discovery overrides. */

import type * as Github from '../github.js'
import { test, expect, vi } from 'vitest'
import { Command } from 'commander'
import { resolve } from 'node:path'
import { registerPortfolio } from './portfolio.js'
import { defaults } from '@commit-fit/domain'
import { z } from 'zod'

const mocks = vi.hoisted(() => ({
  login: vi.fn(),
  discover: vi.fn(),
  orgs: vi.fn(() => ['a', 'b']),
  repos: vi.fn(() => ['a/widget']),
  scan: vi.fn(),
  save: vi.fn(),
  read: vi.fn(),
  custom: false,
}))
vi.mock('../github.js', async (load) => ({
  ...(await load<typeof Github>()),
  /**
   * Create a controllable GitHub command adapter.
   * @returns Stubbed connection methods.
   */
  github: () => ({
    metadata: vi.fn(() => ({})),
    login: mocks.login,
    verify: vi.fn(),
    discover: mocks.discover,
    organizations: mocks.orgs,
    repositories: mocks.repos,
    /**
     * Resolve the test account.
     * @returns Fixed login.
     */
    status: () => 'octo',
    /**
     * Invoke the scan without a network transfer.
     * @param _git - Unused executable.
     * @param name - Requested repository.
     * @param visit - Local analysis callback.
     * @returns Callback result.
     */
    withClone: (
      _git: string,
      name: string,
      visit: (path: string) => Promise<unknown>,
    ) => visit(name),
  }),
}))
vi.mock('node:fs', () => ({ readFileSync: mocks.read }))
vi.mock('../options.js', () => ({
  /**
   * Resolve settings for the selected auth fixture.
   * @returns Command context.
   */
  paths: () => ({
    settings: mocks.custom
      ? {
          ...defaults,
          github: {
            ...defaults.github,
            tokenEnv: 'DEMO_KEY',
            repositories: ['a/widget'],
          },
        }
      : defaults,
    out: 'out',
  }),
}))
vi.mock('../repository-scan.js', () => ({ runScan: mocks.scan }))
vi.mock('../report-store.js', () => ({
  save: mocks.save,
  saveBundle: mocks.save,
}))
vi.mock('@commit-fit/dashboard', () => ({
  /**
   * Represent generated HTML without building the browser bundle.
   * @returns HTML marker.
   */
  dashboard: () => '<html>',
}))
/**
 * Exercise Commander with portfolio arguments.
 * @param args - User arguments.
 * @returns Command completion promise.
 */
function run(...args: string[]) {
  const cli = new Command().exitOverride()
  registerPortfolio(cli)
  return cli.parseAsync(args, { from: 'user' })
}
test('routes OAuth and discovery, isolates same-name repositories and publishes a credential-free index', async () => {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {})
  for (const cmd of ['login', 'orgs', 'status', 'repos'])
    await run('github', cmd)
  await run('github', 'repos', '--org', 'a', 'b')
  expect(mocks.repos).toHaveBeenCalledWith(['a', 'b'])
  expect(log).toHaveBeenCalledWith('octo')
  expect(mocks.login).toHaveBeenCalledOnce()
  await expect(run('github', 'scan')).rejects.toThrow('Specify')
  mocks.scan.mockResolvedValue({
    automation: {
      workflows: ['ci.yml'],
      dependabot: ['bot.yml'],
      comparison: { keys: [{ name: 'PRIVATE_TEST_KEY' }] },
    },
    health: [
      { id: 'test', title: 'test', status: 'unknown', severity: 'medium' },
    ],
    generated: '2026-01-01',
    commits: [
      {
        id: 'tip',
        parents: [],
        date: '2026-01-01',
        files: [],
        added: 4,
        deleted: 1,
        findings: [{}],
      },
    ],
    profiles: [],
    head: 'tip',
    activity: { latestAt: 'now', limited: true },
  })
  await run('github', 'scan', 'a/widget', 'b/widget', '--limit', '10')
  expect(mocks.scan.mock.calls[0]?.[1]).not.toEqual(
    mocks.scan.mock.calls[1]?.[1],
  )
  const bundle = z
    .object({ 'portfolio.json': z.string() })
    .parse(mocks.save.mock.calls[0]?.[1])
  expect(bundle['portfolio.json']).toContain('"lines": 5')
  expect(bundle['portfolio.json']).toContain('"letter": "Unrated"')
  expect(JSON.stringify(bundle)).not.toContain('PRIVATE_TEST_KEY')
  await expect(run('github', 'scan', 'a/widget', 'A/Widget')).rejects.toThrow(
    'Duplicate',
  )
  mocks.read.mockReturnValue(
    JSON.stringify({
      repositories: [{ name: 'local/widget', path: '../sample' }],
    }),
  )
  mocks.scan.mockResolvedValue({ commits: [], profiles: [], head: 'tip' })
  await run('portfolio', 'list/repos.json')
  expect(mocks.scan.mock.lastCall?.[0]).toBe(resolve('sample'))
  const oldCode = process.exitCode
  const inventory = {
    schemaVersion: 1,
    account: 'octo',
    hostname: 'github.com',
    owners: ['a'],
    generated: new Date().toISOString(),
    gaps: [],
    repositories: [
      {
        name: 'a/widget',
        id: 'a',
        ownerId: '1',
        branch: 'main',
        archived: false,
        disabled: false,
        private: false,
        fork: false,
      },
    ],
  }
  mocks.discover
    .mockReturnValueOnce({ ...inventory, gaps: ['missing'] })
    .mockReturnValue(inventory)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  await run('github', 'discover')
  expect(process.exitCode).toBe(1)
  process.exitCode = oldCode
  await run('github', 'scan', '--org', 'a')
  expect(mocks.discover).toHaveBeenLastCalledWith(['a'])
  mocks.read.mockReturnValue(JSON.stringify(inventory))
  await run(
    'github',
    'scan',
    '--inventory',
    'saved.json',
    '--include-forks',
    '--include-archived',
  )
  await expect(
    run('github', 'scan', 'a/name', '--inventory', 'a'),
  ).rejects.toThrow('one source')
  mocks.custom = true
  await expect(
    run('github', '--hostname', 'example.org', 'status'),
  ).rejects.toThrow('github.hostname')
  await run('github', 'scan', '--sbom', '--compare-secrets')
  expect(mocks.scan.mock.lastCall?.[0]).toBe('a/widget')
})
