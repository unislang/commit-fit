/** @file Test scan publication and exit behavior. */

import {
  afterAll,
  describe,
  beforeEach,
  afterEach,
  it,
  vi,
  expect,
} from 'vitest'
import { vol } from 'memfs'
import { Command } from 'commander'
import { defaults } from '@commit-fit/domain'

describe('scan.ts', async () => {
  vi.doMock('../scan-history.js', () => ({
    /**
     * Exercise progress reporting with an in-memory scan.
     * @param _repo - Repository path.
     * @param _opts - Scan settings.
     * @param progress - Progress observer.
     * @returns Fixture scan result.
     */
    scanHistory: (
      _repo: string,
      _opts: { limit?: number },
      progress: (n: number, total: number, id: string) => void,
    ) => {
      progress(1, 1, 'abc')
      return {
        generated: '2026-01-01',
        reuse: _opts.limit
          ? { commits: 1, reviews: 0, requests: 0, analyzed: 0 }
          : undefined,
        head: 'abc',
        profiles: [],
        automation: { workflows: [], dependabot: [] },
        commits: [
          {
            files: [],
            id: 'abc',
            parents: ['one', 'two'],
            findings: [{ severity: 'medium', rule: 'check', detail: 'test' }],
          },
        ],
      }
    },
  }))

  vi.doMock('../report-store.js', async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    save: vi.fn(),
    saveBundle: vi.fn(),
  }))

  vi.doMock('@commit-fit/dashboard', () => ({
    dashboard: vi.fn(() => '<html>fixture</html>'),
  }))

  const { runScan } = await import('../repository-scan.js')
  const { registerScan } = await import('./scan.js')

  afterAll(() => {
    vi.doUnmock('../scan-history.js')
    vi.doUnmock('../report-store.js')
    vi.doUnmock('@commit-fit/dashboard')
    vi.resetModules()
  })

  /**
   * Run the registered scan subcommand.
   * @param args - Command flags.
   * @returns Commander completion promise.
   */
  function scan(...args: string[]) {
    const cli = new Command()
      .exitOverride()
      .option('--repo <dir>', 'repository', '.')
      .option('--out <dir>', 'output', '.')
      .configureOutput({
        /**
         * Suppress expected usage errors in the test output.
         */
        writeErr: () => {},
      })
    registerScan(cli)
    return cli.parseAsync(['scan', ...args], { from: 'user' })
  }

  beforeEach(() => {
    vi.clearAllMocks()
    vol.fromJSON({
      'settings.json': '{}',
      'manifest.spdx.json': JSON.stringify({
        spdxVersion: 'SPDX-2.3',
        name: 'demo',
        packages: [
          { SPDXID: 'SPDXRef-v1', name: 'service', versionInfo: '1' },
          { SPDXID: 'SPDXRef-v2', name: 'service', versionInfo: '2' },
        ],
      }),
    })
  })

  afterEach(vi.restoreAllMocks)

  describe('registerScan', () => {
    it('should validate thresholds and sample counts before scanning', async () => {
      await expect(scan('--limit', '0')).rejects.toThrow(/positive/)
      await expect(scan('--fail-on', 'low')).rejects.toThrow(/medium/)
      await expect(scan('--fail-on-health', 'low')).rejects.toThrow(/medium/)
    })
  })

  describe('runScan', () => {
    it('should respect severity thresholds', async (t) => {
      const before = process.exitCode
      t.onTestFinished(() => {
        process.exitCode = before
      })
      vi.spyOn(console, 'log').mockImplementation(() => {})
      const error = vi.spyOn(console, 'error').mockImplementation(() => {})
      await scan('--limit', '1', '--fail-on', 'high')
      expect(process.exitCode).toBe(before)
      expect(error).toHaveBeenCalledTimes(2)
      expect(error).toHaveBeenCalledWith('1/1 abc')
      expect(error).toHaveBeenCalledWith(
        'Reuse · 1 commit · 0 model results · 0 new reviews',
      )
      vi.stubEnv('COMMIT_FIT_CONFIG', 'settings.json')
      t.onTestFinished(() => {
        vi.unstubAllEnvs()
      })
      await scan()
      expect(process.exitCode).toBe(before)
      const member = await runScan(
        '.',
        'out',
        defaults,
        { provider: 'offline' },
        {
          member: 'team/service',
          metadata: {
            comparison: { captured: 'now', keys: null },
            sbom: undefined,
            diagnostics: [
              {
                id: 'custom',
                /**
                 * Produce a fixed extension reading.
                 * @returns Diagnostic value for policy evaluation.
                 */
                measure: () => ({ value: 2 }),
              },
            ],
          },
        },
      )
      expect(member).toMatchObject({
        portfolioMember: true,
        repo: 'team/service',
      })
      await scan(
        '--sbom-file',
        'manifest.spdx.json',
        '--fail-on-health',
        'high',
      )
      expect(process.exitCode).toBe(before)
      await scan(
        '--sbom-file',
        'manifest.spdx.json',
        '--fail-on-health',
        'medium',
      )
      expect(process.exitCode).toBe(2)
      process.exitCode = before
      await scan('--fail-on', 'medium')
      expect(process.exitCode).toBe(2)
    })
  })
})
