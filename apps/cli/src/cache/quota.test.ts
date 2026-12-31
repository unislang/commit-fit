/** @file Prove request admission and wait budgets with a controlled clock. */
import {
  afterAll,
  describe,
  it,
  beforeEach,
  afterEach,
  expect,
  vi,
} from 'vitest'
import { ok as assertFixture } from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { cacheSchema } from '@commit-fit/domain'

describe('quota.ts', async () => {
  vi.doMock('./database.js', () => ({
    withDatabase: vi.fn(
      (
        _settings: unknown,
        _name: string,
        use: (connection: DatabaseSync) => unknown,
      ) => use(db),
    ),
    exclusive: vi.fn((_connection: unknown, work: () => unknown) => work()),
  }))

  const { quota, sharedQuota } = await import('./quota.js')

  afterAll(() => {
    vi.doUnmock('./database.js')
    vi.resetModules()
  })

  const settings = cacheSchema.parse({ directory: 'local' })

  let db: DatabaseSync

  /**
   * Require a limit to refuse a wait budget one millisecond short of its deadline.
   * @param limit - Limit deferred by fifty milliseconds.
   * @throws If the limit admits the request or sleeps first.
   */
  async function expectRefusal(limit: ReturnType<typeof quota>) {
    const wait = vi.fn()
    await expect(limit.enter(0, 49, wait)).rejects.toThrow(
      'exceeds the wait budget',
    )
    expect(wait).toHaveBeenCalledTimes(0)
  }

  beforeEach(() => {
    db = new DatabaseSync(':memory:')
  })

  afterEach(() => {
    vi.restoreAllMocks()
    db.close()
  })

  describe('quota', () => {
    it('should admit requests after the exact remaining delay', async () => {
      const clock = vi.spyOn(Date, 'now').mockReturnValue(100)
      const wait = vi.fn().mockResolvedValue(undefined)
      const limit = quota(settings, 'example.org', 'rest')
      await limit.defer(20)
      clock.mockReturnValueOnce(104).mockReturnValue(120)
      await limit.enter(0, 16, wait)
      expect(wait).toHaveBeenCalledExactlyOnceWith(16)
    })
    it('should reject a delay beyond the caller budget before sleeping', async () => {
      vi.spyOn(Date, 'now').mockReturnValue(100)
      const limit = quota(settings, 'example.org', 'git')
      await limit.defer(50)
      await expectRefusal(limit)
    })
  })

  describe('sharedQuota', () => {
    it.each([
      ['no cache policy', undefined],
      ['coordination turned off', { ...settings, coordinate: false }],
    ])('should stay uncoordinated with %s', (_label, policy) => {
      expect(sharedQuota(policy, 'example.org', 'rest')).toBeUndefined()
    })
    it('should publish deadlines when coordination is enabled', async () => {
      vi.spyOn(Date, 'now').mockReturnValue(100)
      const limit = sharedQuota(
        { ...settings, coordinate: true },
        'example.org',
        'git',
      )
      assertFixture(limit, 'Expected a coordinated limit')
      await limit.defer(50)
      await expectRefusal(limit)
    })
  })
})
