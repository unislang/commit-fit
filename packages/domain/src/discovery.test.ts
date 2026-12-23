/** @file Test GitHub inventory contracts. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { githubInventorySchema } from './discovery.js'

describe('discovery.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('githubInventorySchema.parse', () => {
    it('should validate identity, schema version and safe owner/repository names', () => {
      const repo = {
        name: 'a/app',
        id: 'R_1',
        ownerId: 'O_1',
        branch: 'main',
        archived: false,
        fork: false,
        disabled: false,
        private: true,
      }
      const inventory = {
        schemaVersion: 1,
        hostname: 'example.org',
        account: 'owner',
        generated: new Date().toISOString(),
        owners: ['a'],
        gaps: [],
        repositories: [repo],
      }
      expect(githubInventorySchema.parse(inventory)).toEqual(inventory)
      for (const change of [
        { schemaVersion: 2 },
        { owners: ['a/b'] },
        { repositories: [repo, repo] },
        { repositories: [{ ...repo, name: '../app' }] },
      ])
        expect(
          githubInventorySchema.safeParse({ ...inventory, ...change }).success,
        ).toBe(false)
    })
  })
})
