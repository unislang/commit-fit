/** @file Test health enrichment and diagnostic extensions. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { vol } from 'memfs'
import { healthPolicy, type Report } from '@commit-fit/domain'
import { attachHealth } from './repository-health.js'

describe('repository-health.ts', () => {
  beforeEach(() => {
    vol.fromJSON({
      'manifest.spdx.json': JSON.stringify({
        spdxVersion: 'SPDX-2.3',
        name: 'fixture',
        packages: ['abc', 'def', 'ghi'].map((name) => ({
          name,
          SPDXID: `SPDXRef-${name}`,
        })),
      }),
    })
  })

  afterEach(vi.restoreAllMocks)

  describe('attachHealth', () => {
    it('should capture a provider-independent repository manifest with a registered diagnostic', async () => {
      const report: Report = {
        head: 'abc',
        repo: 'service',
        generated: 'now',
        provider: 'offline',
        commits: [],
        profiles: [],
      }
      const policy = healthPolicy.parse({
        rules: [
          {
            id: 'packages',
            title: 'Dependency count',
            severity: 'medium',
            action: 'Audit dependency scope',
            conditions: {
              all: [{ fact: 'packages', operator: 'greaterThan', value: 1 }],
            },
          },
        ],
      })
      const result = await attachHealth(
        Object.freeze(report),
        policy,
        {
          diagnostics: [
            {
              id: 'packages',
              /**
               * Observe a report through the extension interface.
               * @param r - Enriched report.
               * @returns Test diagnostic reading.
               */
              measure: (r) => ({ value: r.sbom?.packages.length ?? null }),
            },
          ],
        },
        'manifest.spdx.json',
      )
      expect(result.report.health[0]?.status).toBe('review')
      expect(report.health).toBeUndefined()
      expect(
        JSON.parse(String(result.artifacts['manifest.json'])),
      ).toMatchObject({
        schemaVersion: 1,
        head: 'abc',
        dependencies: 3,
      })
    })
  })
})
