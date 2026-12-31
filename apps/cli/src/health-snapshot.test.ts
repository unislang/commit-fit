/** @file Test health checkpoint compatibility and publication. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defaults, type Report } from '@commit-fit/domain'
import { fingerprint } from './fingerprint.js'
import { previousSnapshot, prepareSnapshot } from './health-snapshot.js'
import { ok as assertFixture } from 'node:assert/strict'

describe('health-snapshot.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('prepareSnapshot', () => {
    it('should compare only committed checkpoints of the right repository and policy and strip observations', (t) => {
      const directory = mkdtempSync(join(tmpdir(), 'fit-state-'))
      t.onTestFinished(() => {
        rmSync(directory, { recursive: true, force: true })
      })
      const store = { directory, identity: fingerprint('a') }
      const policy = fingerprint('v1')
      const report: Report = {
        repo: 'one',
        head: 'abc',
        generated: 'today',
        provider: 'offline',
        commits: [],
        profiles: [],
        health: defaults.health.rules.map((r) => ({
          ...r,
          status: 'review',
          observations: {},
        })),
      }
      const { publish } = prepareSnapshot(store, policy, report)
      expect(previousSnapshot(store)).toBeUndefined()
      publish()
      const previous = previousSnapshot(store)
      assertFixture(previous)
      expect(previous.checks[0]).not.toHaveProperty('observations')
      const check = report.health?.[0]
      assertFixture(check)
      check.status = 'unknown'
      expect(
        prepareSnapshot(store, fingerprint('v2'), report).change,
      ).toBeUndefined()
      const { change } = prepareSnapshot(store, policy, Object.freeze(report))
      expect(change).toMatchObject({
        changes: [{ from: 'review', to: 'unknown' }],
      })
      const file = join(directory, store.identity + '.json')
      writeFileSync(
        file,
        JSON.stringify({ ...previous, identity: fingerprint('b') }),
      )
      expect(previousSnapshot(store)).toBeUndefined()
      vi.spyOn(console, 'error').mockImplementation(() => {})
      writeFileSync(file, 'bad')
      expect(previousSnapshot(store)).toBeUndefined()
    })
  })
})
