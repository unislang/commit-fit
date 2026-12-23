/** @file Test transaction cleanup through the SQLite command boundary. */
import { describe, it, beforeEach, afterEach, expect, vi } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { cacheSchema } from '@commit-fit/domain'
import { exclusive, withDatabase } from './database.js'
describe('database.ts', () => {
  const execute = vi.fn<(sql: string) => void>()
  let db: DatabaseSync
  beforeEach(() => {
    db = new DatabaseSync(':memory:')
    execute.mockClear()
    vi.spyOn(db, 'exec').mockImplementation(execute)
  })
  afterEach(() => {
    vi.restoreAllMocks()
    db.close()
  })
  describe('exclusive', () => {
    it('should commit only after the callback returns', async () => {
      const work = vi.fn(() => 7)
      await expect(exclusive(db, work)).resolves.toBe(7)
      expect(work).toHaveBeenCalledExactlyOnceWith()
      expect(execute.mock.calls).toEqual([['BEGIN IMMEDIATE'], ['COMMIT']])
    })
    it('should roll back on callback failure and preserve the cause', async () => {
      const failure = Error('failed')
      await expect(exclusive(db, () => Promise.reject(failure))).rejects.toBe(
        failure,
      )
      expect(execute.mock.calls).toEqual([['BEGIN IMMEDIATE'], ['ROLLBACK']])
    })
  })
  describe('withDatabase', () => {
    it('should reject an invalid name before opening a database', async () => {
      const use = vi.fn()
      await expect(
        withDatabase(cacheSchema.parse({ directory: 'local' }), '../bad', use),
      ).rejects.toThrow('Invalid cache')
      expect(use).toHaveBeenCalledTimes(0)
    })
  })
})
