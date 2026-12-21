/** @file Test automation discovery and secret metadata comparisons. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { defaults } from '@commit-fit/domain'
import { automationInventory, compareSecretDates } from './automation.js'

describe('automation.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('automationInventory', () => {
    it('should detect tracked workflow and Dependabot paths and compares normalized key dates', () => {
      expect(
        automationInventory(
          [
            '.github/workflows/test.yaml',
            '.github/dependabot.yml',
            'ignore',
          ].map((path) => ({ path })),
          defaults.github,
        ),
      ).toEqual({
        workflows: ['.github/workflows/test.yaml'],
        dependabot: ['.github/dependabot.yml'],
      })
      /**
       * Generate dated key metadata.
       * @param name - Secret name.
       * @param year - Update year.
       * @returns Key timestamp fixture.
       */
      const key = (name: string, year = 2023) => ({
        name,
        updated_at: String(year) + '-10-01T10:00:00Z',
      })
      expect(
        compareSecretDates(
          [key('a'), key('b'), key('c'), key('d')],
          [key('A', 2022), key('b', 2024), key('C'), key('E')],
        ).map((k) => k.state),
      ).toEqual([
        'Dependabot older',
        'Actions older',
        'Same date',
        'Actions only',
        'Dependabot only',
      ])
    })
  })
})
