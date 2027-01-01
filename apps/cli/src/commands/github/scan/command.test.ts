/** @file Test the GitHub scan subcommand, its repository sources and its discovery overrides. */

import { afterAll, beforeEach, describe, it, vi, expect } from 'vitest'
import type * as Github from '../../../github.js'
import { defaults } from '@commit-fit/domain'
import { z } from 'zod'
import { inventory, invoke, registered } from '../session.fixtures.js'

describe('command.ts', async () => {
  const configured = {
    ...defaults,
    github: {
      ...defaults.github,
      tokenEnv: 'DEMO_KEY',
      repositories: ['a/widget'],
    },
  }
  const report = {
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
  }
  const mocks = {
    discover: vi.fn(() => inventory),
    scan: vi.fn<(path: string, out: string) => Promise<unknown>>(() =>
      Promise.resolve(report),
    ),
    save: vi.fn<(out: string, content: unknown) => void>(),
    read: vi.fn(),
    paths: vi.fn(() => ({ settings: defaults, out: 'out' })),
  }
  const client = {
    metadata: vi.fn(() => ({})),
    verify: vi.fn(),
    discover: mocks.discover,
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
  }
  const github = vi.fn(() => client)

  vi.doMock('../../../github.js', async (load) => ({
    ...(await load<typeof Github>()),
    github,
  }))
  vi.doMock('../../../json-file.js', () => ({ readJson: mocks.read }))
  vi.doMock('../../../options.js', () => ({ paths: mocks.paths }))
  vi.doMock('../../../repository-scan.js', () => ({ runScan: mocks.scan }))
  vi.doMock('../../../report-store.js', () => ({
    save: mocks.save,
    saveBundle: mocks.save,
  }))
  vi.doMock('@commit-fit/dashboard', () => ({
    /**
     * Represent generated HTML without building the browser bundle.
     * @returns HTML marker.
     */
    dashboard: () => '<html>',
  }))

  const { registerGithubScan } = await import('./command.js')

  beforeEach(() => {
    mocks.paths.mockReturnValue({ settings: defaults, out: 'out' })
  })

  afterAll(() => {
    vi.doUnmock('../../../github.js')
    vi.doUnmock('../../../json-file.js')
    vi.doUnmock('../../../options.js')
    vi.doUnmock('../../../repository-scan.js')
    vi.doUnmock('../../../report-store.js')
    vi.doUnmock('@commit-fit/dashboard')
    vi.resetModules()
  })

  /**
   * Run the scan subcommand with console output captured.
   * @param args - Arguments that follow `github scan`.
   * @returns The program and group that the subcommand was registered with.
   * @throws If Commander rejects the arguments or the scan fails.
   */
  function run(...args: string[]) {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
    return invoke(registerGithubScan, 'scan', ...args)
  }

  /**
   * List the repository paths that were scanned, in order.
   * @returns First argument of every recorded scan.
   */
  function scanned() {
    return mocks.scan.mock.calls.map(([path]) => path)
  }

  describe('registerGithubScan', () => {
    it('should describe the subcommand with its source, policy and shared scan options', async () => {
      const { group } = await run('a/widget')
      expect(registered(group)).toEqual([
        {
          name: 'scan',
          description:
            'Scan repositories by name, organization or discovery inventory',
          flags: [
            '--inventory <path>',
            '--org <owners...>',
            '--include-forks',
            '--include-archived',
            '--compare-secrets',
            '--no-compare-secrets',
            '--sbom',
            '--no-sbom',
            '--fail-on-health <level>',
            '--provider <name>',
            '-n, --limit <count>',
          ],
        },
      ])
    })

    it('should require a repository when none is named or configured', async () => {
      await expect(run()).rejects.toThrow('Specify')
      expect(scanned()).toEqual([])
    })

    it('should isolate same-name repositories and publish a credential-free index', async () => {
      await run('a/widget', 'b/widget', '--limit', '10')
      expect(github).toHaveBeenCalledExactlyOnceWith(
        defaults.github,
        defaults.cache,
      )
      expect(scanned()).toEqual(['a/widget', 'b/widget'])
      const outputs = mocks.scan.mock.calls.map(([, out]) => out)
      expect(new Set(outputs).size).toBe(2)
      const bundle = z
        .object({ 'portfolio.json': z.string() })
        .parse(mocks.save.mock.calls[0]?.[1])
      expect(bundle['portfolio.json']).toContain('"lines": 5')
      expect(bundle['portfolio.json']).toContain('"letter": "Unrated"')
      expect(JSON.stringify(bundle)).not.toContain('PRIVATE_TEST_KEY')
    })

    it('should reject repositories that differ only by letter case', async () => {
      await expect(run('a/widget', 'A/Widget')).rejects.toThrow('Duplicate')
      expect(scanned()).toEqual([])
    })

    it('should discover the named organizations through the scan client', async () => {
      await run('--org', 'a')
      expect(github).toHaveBeenCalledTimes(1)
      expect(mocks.discover).toHaveBeenCalledExactlyOnceWith(['a'])
      expect(mocks.discover).toHaveBeenLastCalledWith(['a'])
      expect(mocks.save).toHaveBeenCalledWith(
        'out',
        'github-inventory.json',
        JSON.stringify(inventory, null, 2),
      )
      expect(scanned()).toEqual(['a/widget'])
    })

    it('should scan a saved inventory under the discovery flags', async () => {
      mocks.read.mockReturnValueOnce(inventory)
      await run(
        '--inventory',
        'saved.json',
        '--include-forks',
        '--include-archived',
      )
      expect(mocks.read).toHaveBeenCalledExactlyOnceWith('saved.json')
      expect(mocks.discover).toHaveBeenCalledTimes(0)
      expect(github).toHaveBeenCalledExactlyOnceWith(
        { ...defaults.github, includeForks: true, includeArchived: true },
        defaults.cache,
      )
      expect(scanned()).toEqual(['a/widget'])
    })

    it('should reject an invalid saved inventory', async () => {
      mocks.read.mockReturnValueOnce({ repositories: [] })
      await expect(run('--inventory', 'saved.json')).rejects.toThrow(
        /schemaVersion/,
      )
      expect(mocks.read).toHaveBeenCalledExactlyOnceWith('saved.json')
      expect(github).toHaveBeenCalledExactlyOnceWith(
        defaults.github,
        defaults.cache,
      )
      expect(mocks.discover).toHaveBeenCalledTimes(0)
      expect(mocks.save).toHaveBeenCalledTimes(0)
      expect(scanned()).toEqual([])
    })

    it.each([
      [['a/name', '--inventory', 'a']],
      [['a/name', '--org', 'a']],
      [['--org', 'a', '--inventory', 'a']],
    ])('should reject the combined sources %j', async (args) => {
      await expect(run(...args)).rejects.toThrow(
        'Choose one source of repositories',
      )
      expect(github).toHaveBeenCalledTimes(0)
    })

    it.each([
      [['--sbom', '--compare-secrets'], { sbom: true, compareSecrets: true }],
      [
        ['--no-sbom', '--no-compare-secrets'],
        { sbom: false, compareSecrets: false },
      ],
    ])(
      'should scan the configured repositories with %j',
      async (flags, policy) => {
        mocks.paths.mockReturnValue({ settings: configured, out: 'out' })
        await run(...flags)
        expect(github).toHaveBeenCalledExactlyOnceWith(
          { ...configured.github, ...policy },
          configured.cache,
        )
        expect(scanned()).toEqual(['a/widget'])
      },
    )
  })
})
