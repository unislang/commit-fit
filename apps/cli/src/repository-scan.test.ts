/** @file Verify publication precedes health baseline changes for single and portfolio scans. */

import {
  afterAll,
  describe,
  beforeEach,
  afterEach,
  it,
  vi,
  expect,
} from 'vitest'
import { cacheSchema, defaults, snapshotSchema } from '@commit-fit/domain'
import { analyze } from '@commit-fit/analysis'

describe('repository-scan.ts', async () => {
  vi.doMock('./scan-history.js', () => ({
    scanHistory: vi.fn().mockResolvedValue({
      repo: 'service',
      generated: '2026-01-01',
      head: 'abc',
      provider: 'offline',
      profiles: [],
      commits: [],
      automation: { workflows: [], dependabot: [] },
    }),
  }))

  vi.doMock('./report-store.js', async (load) => ({
    ...(await load<Record<string, unknown>>()),
    save: vi.fn(),
    saveBundle: vi.fn(),
  }))

  vi.doMock('@commit-fit/dashboard', () => ({
    dashboard: vi.fn(() => '<html>fixture</html>'),
  }))

  const { scanHistory } = await import('./scan-history.js')

  const { runScan } = await import('./repository-scan.js')

  const { save, saveBundle } = await import('./report-store.js')

  afterAll(() => {
    vi.doUnmock('./scan-history.js')
    vi.doUnmock('./report-store.js')
    vi.doUnmock('@commit-fit/dashboard')
    vi.resetModules()
  })

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('runScan', () => {
    it('should keep the original baseline when installing the report fails', async () => {
      vi.mocked(saveBundle).mockImplementationOnce(() => {
        throw Error('write failed')
      })
      await expect(runScan('.', 'out', defaults, {})).rejects.toThrow(
        'write failed',
      )
      expect(save).toHaveBeenCalledTimes(0)
      vi.spyOn(console, 'log').mockImplementation(() => {})
      const report = await runScan(
        '.',
        'out',
        defaults,
        {},
        { member: 'team/service' },
      )
      expect(report.repo).toBe('team/service')
      expect(saveBundle).toHaveBeenCalledTimes(2)
      expect(saveBundle).toHaveBeenLastCalledWith(
        'out',
        expect.objectContaining({
          'knowledge.json': JSON.stringify(report, null, 2),
        }),
      )
      const files = vi.mocked(saveBundle).mock.lastCall?.[1]
      expect(files?.['insights.json']).toContain('"repositoryGrade"')
      expect(files?.['grade.csv']).toContain('version,window,from_exclusive')
      expect(console.log).toHaveBeenCalledTimes(2)
      expect(console.log).toHaveBeenCalledWith(
        expect.stringContaining('Repository grade · Unrated'),
      )
      expect(files?.['findings.csv']).toContain('commit,priority')
      expect(files?.['file-evidence.csv']).toContain(
        'path,touches,direct,associated_only',
      )
      expect(save).toHaveBeenCalledExactlyOnceWith(
        expect.any(String),
        expect.any(String),
        expect.any(String),
      )
      expect(vi.mocked(saveBundle).mock.invocationCallOrder[1]).toBeLessThan(
        Number(vi.mocked(save).mock.invocationCallOrder[0]),
      )
    })
    it('should keep compatible baselines across storage moves and isolates a new reviewer revision', async () => {
      vi.spyOn(console, 'log').mockImplementation(() => {})
      /**
       * Run the publication pipeline and read the persisted policy identifier.
       * @param directory - Storage root, independent of the report.
       * @param revision - Manual analysis revision.
       * @returns Health policy key written to the baseline.
       * @throws On scan or checkpoint validation failures.
       */
      async function policy(directory: string, revision: string) {
        const cache = cacheSchema.parse({ directory, revision })
        await runScan('.', 'out', { ...defaults, cache }, {})
        return snapshotSchema.parse(
          JSON.parse(String(vi.mocked(save).mock.lastCall?.[2])),
        ).policy
      }
      const original = await policy('one', '1')
      expect(await policy('two', '1')).toBe(original)
      expect(await policy('one', '2')).not.toBe(original)
    })
    it('should report the missing diff separately from the scan alert count', async () => {
      const warning = vi.spyOn(console, 'warn').mockImplementation(() => {})
      vi.spyOn(console, 'log').mockImplementation(() => {})
      const c = analyze({
        id: 'abc',
        parents: ['missing'],
        name: 'test',
        email: 'a',
        subject: 'a',
        message: '',
        date: '2026-01-01',
        diff: '',
        files: [],
      })
      const fixture = {
        repo: 'service',
        generated: '2026-01-01',
        head: 'abc',
        provider: 'offline',
        profiles: [],
        commits: [{ ...c, diffUnavailable: 'shallow' as const }],
      }
      vi.mocked(scanHistory).mockResolvedValueOnce(fixture)
      await runScan('.', 'out', defaults, {})
      expect(warning).toHaveBeenCalledExactlyOnceWith(
        expect.stringContaining('1 revision without a diff'),
      )
      vi.mocked(scanHistory).mockResolvedValueOnce({
        ...fixture,
        commits: [
          ...fixture.commits,
          { ...c, id: 'def', diffUnavailable: 'shallow' },
        ],
      })
      await runScan('.', 'out', defaults, {})
      expect(warning).toHaveBeenCalledTimes(2)
      expect(warning).toHaveBeenCalledWith(
        expect.stringContaining('2 revisions without a diff'),
      )
    })
  })
})
