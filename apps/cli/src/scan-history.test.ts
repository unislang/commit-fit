/** @file Test streamed scan coverage and review eligibility. */

import {
  afterAll,
  describe,
  beforeEach,
  afterEach,
  it,
  vi,
  expect,
} from 'vitest'
import { defaults } from '@commit-fit/domain'

describe('scan-history.ts', async () => {
  const review = vi.fn(() =>
    Promise.resolve({
      type: 'fix',
      description: 'fix input',
      summary: 'guard',
      feature: 'api',
      findings: [],
    }),
  )
  vi.doMock('@commit-fit/ai', () => ({
    /**
     * Supply the observable review function.
     * @returns Model review spy.
     */
    reviewer: () => review,
  }))

  vi.doMock('@commit-fit/git', () => ({
    /**
     * Provide root, empty and merge cases.
     * @returns In-memory repository adapter.
     */
    repository: () => ({
      head: 'merge',
      shallow: vi.fn(() => false),
      /**
       * Represent a revision without automation files.
       * @returns Empty tree.
       */
      tree: () => [],
      /**
       * Deliver content only for nonempty fixtures.
       * @param options - Revision selector.
       * @param accept - Patch line consumer.
       * @returns Resolved stream completion.
       */
      streamDiff: ({ id }: { id: string }, accept: (s: string) => void) => {
        if (id !== 'empty') accept('patch')
        return Promise.resolve()
      },
      /**
       * Include an out-of-scope tag alongside a visible revision.
       * @returns Fixture tag records.
       */
      tags: () => [
        { name: 'main', commit: 'merge' },
        { name: 'elsewhere', commit: 'other' },
      ],
      /**
       * Provide source text for complexity analysis.
       * @returns Before and after snapshots.
       */
      sources: () =>
        new Map([['code.js', { before: '', after: 'function f() {}' }]]),
      /**
       * Specify the ordered scan fixture.
       * @returns Revision IDs.
       */
      history: () => ['root', 'empty', 'merge'],
      /**
       * Build metadata and paths for a test revision.
       * @param id - Revision ID.
       * @returns Synthetic patch.
       */
      inspect: (id: string) => ({
        id,
        subject: 'Update',
        date: '2025-01-01',
        email: 'e',
        name: 'n',
        files: [{ path: 'code.js', binary: false, added: 1, deleted: 0 }],
        parents: id === 'merge' ? ['root', 'empty'] : [],
        message: '',
        diff: id === 'empty' ? '' : 'patch',
      }),
    }),
  }))

  const { scanHistory } = await import('./scan-history.js')

  afterAll(() => {
    vi.doUnmock('@commit-fit/ai')
    vi.doUnmock('@commit-fit/git')
    vi.resetModules()
  })

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('scanHistory', () => {
    it('should send only non-empty non-merge revisions to the model', async () => {
      const progress = vi.fn()
      const report = await scanHistory(
        '.',
        {
          provider: 'ollama',
          model: 'demo',
          maxDiffChars: 2,
          settings: defaults,
        },
        progress,
      )
      expect(review).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ id: 'root', parents: [], subject: 'Update' }),
      )
      expect(report.revisions).toEqual([{ name: 'main', commit: 'merge' }])
      expect(progress).toHaveBeenCalledTimes(3)
      expect(progress.mock.calls).toEqual([
        [1, 3, 'root'],
        [2, 3, 'empty'],
        [3, 3, 'merge'],
      ])
      expect(report.commits.map((c) => c.reviewed)).toEqual([
        'partial',
        'rules',
        'rules',
      ])
    })
    it('should use offline rules without per-commit progress', async () => {
      const progress = vi.fn()
      const result = await scanHistory('.', { provider: 'offline' }, progress)
      expect(result.commits.every((c) => c.reviewed === 'rules')).toBe(true)
      expect(result.activity).toMatchObject({ windowDays: 30, limited: false })
      expect(progress).toHaveBeenCalledTimes(0)
    })
    it('should retain full counts when the model input is bounded', async () => {
      const report = await scanHistory(
        '.',
        { provider: 'ollama', model: 'demo' },
        vi.fn(),
      )
      expect(report.commits[0]?.reviewed).toBe('full')
      expect(report.commits[0]?.added).toBe(1)
    })
  })
})
