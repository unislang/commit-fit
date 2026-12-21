/** @file Exercise transaction cleanup, independent leases and local storage confinement. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cacheSchema } from '@commit-fit/domain'
import { exclusive, withDatabase, cacheRoot } from './database.js'

describe('database.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('withDatabase', () => {
    it('should roll back failed operations and releases the writer lock for the next connection', async (t) => {
      const directory = mkdtempSync(join(tmpdir(), 'cf-state-'))
      t.onTestFinished(() => {
        rmSync(directory, { recursive: true, force: true })
      })
      const config = cacheSchema.parse({ directory, lockTimeoutMs: 20 })
      await withDatabase(config, 'fixture', async (db) => {
        db.exec('CREATE TABLE data (value TEXT)')
        await expect(
          exclusive(db, () => {
            db.exec("INSERT INTO data VALUES ('bad')")
            throw Error('interrupted')
          }),
        ).rejects.toThrow('interrupted')
        expect(db.prepare('SELECT * FROM data').all()).toHaveLength(0)
        await exclusive(db, async () => {
          await expect(
            withDatabase(config, 'fixture', (other) =>
              exclusive(other, () => true),
            ),
          ).rejects.toThrow(/locked|busy/i)
          db.exec("INSERT INTO data VALUES ('good')")
        })
      })
      expect(
        await withDatabase(
          config,
          'fixture',
          (db) => db.prepare('SELECT value FROM data').get()?.value,
        ),
      ).toBe('good')
      await expect(
        withDatabase(config, '../invalid', () => true),
      ).rejects.toThrow('Invalid')
    })
  })

  describe('cacheRoot', () => {
    it('should refuse linked version directories and database files', async (t) => {
      const directory = mkdtempSync(join(tmpdir(), 'cf-link-'))
      t.onTestFinished(() => {
        rmSync(directory, { recursive: true, force: true })
      })
      const target = mkdtempSync(join(directory, 'target-'))
      const config = cacheSchema.parse({ directory })
      symlinkSync(target, join(directory, 'v1'), 'junction')
      expect(() => cacheRoot(config)).toThrow('directory')
      const nested = { ...config, directory: join(directory, 'safe') }
      symlinkSync(target, join(cacheRoot(nested), 'fixture.sqlite'), 'junction')
      await expect(withDatabase(nested, 'fixture', () => true)).rejects.toThrow(
        'Unsafe',
      )
    })
  })
})
