/** @file Verify publication precedes health baseline changes for single and portfolio scans. */

import { expect, test, vi } from 'vitest'
import { cacheSchema, defaults, snapshotSchema } from '@commit-fit/domain'
import { runScan } from './repository-scan.js'
import { save, saveBundle } from './report-store.js'

vi.mock('./scan-history.js', () => ({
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
vi.mock('./report-store.js', async (load) => ({
  ...(await load<Record<string, unknown>>()),
  save: vi.fn(),
  saveBundle: vi.fn(),
}))

test('keeps the original baseline when installing the report fails', async () => {
  vi.mocked(saveBundle).mockImplementationOnce(() => {
    throw Error('write failed')
  })
  await expect(runScan('.', 'out', defaults, {})).rejects.toThrow(
    'write failed',
  )
  expect(save).not.toHaveBeenCalled()
  vi.spyOn(console, 'log').mockImplementation(() => {})
  const report = await runScan('.', 'out', defaults, {}, 'team/service')
  expect(report.repo).toBe('team/service')
  expect(saveBundle).toHaveBeenCalledTimes(2)
  expect(save).toHaveBeenCalledOnce()
  expect(vi.mocked(saveBundle).mock.invocationCallOrder[1]).toBeLessThan(
    Number(vi.mocked(save).mock.invocationCallOrder[0]),
  )
})
test('keeps compatible baselines across storage moves and isolates a new reviewer revision', async () => {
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
