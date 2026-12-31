/** @file Test portfolio coverage and failure isolation. */

import {
  afterAll,
  describe,
  beforeEach,
  afterEach,
  it,
  vi,
  expect,
} from 'vitest'
import { defaults, type GithubInventory } from '@commit-fit/domain'

describe('portfolio-runner.ts', async () => {
  vi.doMock('node:fs', () => ({
    /**
     * Simulate availability of a previous report.
     * @returns Fixture existence flag.
     */
    existsSync: () => true,
  }))

  const mocks = {
    scan: vi.fn(),
    prior: vi.fn(),
    metadata: vi.fn(),
    verify: vi.fn(),
    save: vi.fn(),
  }

  vi.doMock('./health-snapshot.js', () => ({
    previousSnapshot: mocks.prior,
  }))

  vi.doMock('./repository-scan.js', () => ({ runScan: mocks.scan }))

  vi.doMock('./report-store.js', () => ({ saveBundle: mocks.save }))

  vi.doMock('@commit-fit/dashboard', () => ({
    /**
     * Substitute a compact report page.
     * @returns Fixture HTML.
     */
    dashboard: () => '<html>',
  }))

  vi.doMock('./github.js', () => ({
    /**
     * Simulate a portfolio connection.
     * @returns Controlled GitHub operations.
     */
    github: () => ({
      /**
       * Return the active test identity.
       * @returns Fixture login.
       */
      status: () => 'user',
      verify: mocks.verify,
      metadata: mocks.metadata,
      /**
       * Run a visitor against a stand-in repository.
       * @param _git - Unused executable.
       * @param name - Repository slug.
       * @param visit - Scan callback.
       * @returns Callback result.
       */
      withClone: (
        _git: string,
        name: string,
        visit: (path: string) => unknown,
      ) => visit(name),
    }),
  }))

  const { publishPortfolio } = await import('./portfolio-runner.js')

  afterAll(() => {
    vi.doUnmock('node:fs')
    vi.doUnmock('./health-snapshot.js')
    vi.doUnmock('./repository-scan.js')
    vi.doUnmock('./report-store.js')
    vi.doUnmock('@commit-fit/dashboard')
    vi.doUnmock('./github.js')
    vi.resetModules()
  })

  const entry = {
    name: 'org/service',
    branch: 'main',
    id: 'R1',
    ownerId: 'O1',
    fork: false,
    archived: false,
    disabled: false,
    private: true,
  }

  const inventory: GithubInventory = {
    hostname: 'github.com',
    account: 'user',
    generated: 'now',
    schemaVersion: 1,
    owners: ['org'],
    gaps: [],
    repositories: [entry],
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('publishPortfolio', () => {
    it('should separate inventory exclusions, refresh failures and successes without disclosing upstream errors', async (t) => {
      const code = process.exitCode
      t.onTestFinished(() => {
        process.exitCode = code
      })
      const err = vi.spyOn(console, 'error').mockImplementation(() => {})
      vi.spyOn(console, 'log').mockImplementation(() => {})
      const config = { settings: defaults, out: 'out' }
      /**
       * Execute the portfolio scenario.
       * @param data - Inventory fixture.
       * @returns Portfolio publication result.
       */
      const run = (data: GithubInventory) =>
        publishPortfolio(
          config,
          data.repositories.map((entry) => ({ name: entry.name, entry })),
          {},
          { connection: defaults.github, inventory: data },
        )
      await expect(
        run({ ...inventory, hostname: 'other.example' }),
      ).rejects.toThrow('different host')
      await expect(run({ ...inventory, account: 'another' })).rejects.toThrow(
        'account',
      )
      mocks.verify.mockImplementationOnce(() => {
        throw Error('sensitive')
      })
      mocks.metadata.mockRejectedValueOnce(Error('private'))
      mocks.prior.mockReturnValueOnce({
        key: 'a'.repeat(32),
        generated: 'yesterday',
        head: 'old',
      })
      mocks.scan
        .mockRejectedValueOnce(Error('internal'))
        .mockResolvedValueOnce({ profiles: [], commits: [], head: 'today' })
      const portfolio = await run({
        ...inventory,
        repositories: [
          entry,
          { ...entry, name: 'b/b' },
          { ...entry, name: 'a/a' },
          { ...entry, name: 'ok/repo' },
          { ...entry, name: 'org/fork', fork: true },
          { ...entry, name: 'org/disabled', disabled: true },
          { ...entry, name: 'org/old', archived: true },
        ],
      })
      expect(portfolio).toMatchObject({
        failures: [
          { stage: 'identity', previous: { head: 'old' } },
          { stage: 'metadata' },
          { stage: 'analysis' },
        ],
        skipped: [
          { reason: 'fork' },
          { reason: 'disabled' },
          { reason: 'archived' },
        ],
      })
      expect(portfolio.repositories.map((entry) => entry.name)).toEqual([
        'repo',
      ])
      expect(JSON.stringify([portfolio, err.mock.calls])).not.toMatch(
        /sensitive|private|internal/,
      )
      expect(process.exitCode).toBe(1)
    })
  })
})
