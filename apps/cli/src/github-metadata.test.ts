/** @file Test SBOM export and paginated key timestamps. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { githubRest } from './github-rest.js'
import { githubSchema } from '@commit-fit/domain'
import { downloadSbom, downloadKeyDates } from './github-metadata.js'

describe('github-metadata.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('downloadSbom', () => {
    it('should redact non-standard export failures', async () => {
      const rest = { get: vi.fn().mockRejectedValue('private'), pages: vi.fn() }
      await expect(downloadSbom(rest, 'a/b', 'github.com')).rejects.toThrow(
        'SBOM export failed for a/b',
      )
    })
    it('should retry transient responses and stop at the configured limit', async (t) => {
      t.onTestFinished(() => {
        vi.unstubAllGlobals()
      })
      const config = githubSchema.parse({ retries: 1, maxRetryAfterSeconds: 1 })
      /**
       * Construct an HTTP failure for the transport.
       * @param status - HTTP status.
       * @param message - Public error body.
       * @param headers - Response headers.
       * @returns Failed fetch response.
       */
      const fail = (status: number, message = 'failure', headers = {}) =>
        Response.json({ message }, { status, headers })
      const mock = vi
        .fn()
        .mockResolvedValueOnce(fail(503))
        .mockResolvedValueOnce(Response.json({ sbom: { packages: [] } }))
      vi.stubGlobal('fetch', mock)
      const result = await downloadSbom(
        githubRest(config, 'demo'),
        'acme/service',
        config.hostname,
      )
      expect(result.data).toEqual({ packages: [] })
      expect(mock).toHaveBeenCalledTimes(2)
      expect(mock.mock.calls[0]?.[0]).toBe(
        'https://api.github.com/repos/acme/service/dependency-graph/sbom',
      )
      mock.mockResolvedValueOnce(
        fail(403, 'secondary rate limit', { 'retry-after': '99' }),
      )
      await expect(
        downloadSbom(
          githubRest({ ...config, hostname: 'acme.ghe.com' }, 'demo'),
          'a/b',
          config.hostname,
        ),
      ).rejects.toThrow('rate limits')
      mock
        .mockResolvedValueOnce(
          fail(403, 'secondary rate limit', { 'retry-after': '1' }),
        )
        .mockResolvedValueOnce(Response.json({ sbom: {} }))
      await downloadSbom(
        githubRest({ ...config, hostname: 'git.example.org' }, 'demo'),
        'a/b',
        config.hostname,
      )
      expect(mock).toHaveBeenCalledTimes(5)
      expect(mock).toHaveBeenLastCalledWith(
        'https://git.example.org/api/v3/repos/a/b/dependency-graph/sbom',
        expect.any(Object),
      )
      mock.mockResolvedValueOnce(fail(401, 'demo'))
      await expect(
        downloadSbom(githubRest(config, 'demo'), 'a/b', config.hostname),
      ).rejects.toThrow('HTTP 401')
      expect(mock).toHaveBeenCalledTimes(6)
      expect(mock).toHaveBeenLastCalledWith(
        'https://api.github.com/repos/a/b/dependency-graph/sbom',
        expect.any(Object),
      )
      mock.mockResolvedValueOnce(Response.json({}))
      await expect(
        downloadSbom(githubRest(config, 'demo'), 'a/b', config.hostname),
      ).rejects.toThrow('SBOM export failed')
    })
  })

  describe('downloadKeyDates', () => {
    it('should compare repository metadata across pages and preserves missing access as unknown', async (t) => {
      t.onTestFinished(() => {
        vi.unstubAllGlobals()
      })
      const settings = githubSchema.parse({})
      /**
       * Construct one page of key metadata.
       * @param name - Secret name.
       * @param day - Update day.
       * @param count - Reported total count.
       * @returns JSON page with an extra private field.
       */
      const page = (name: string, day: number, count: number) =>
        Response.json({
          total_count: count,
          secrets: [
            {
              name,
              updated_at: '2026-04-0' + String(day) + 'T00:00:00Z',
              unexpected: 'private',
            },
          ],
        })
      const mock = vi
        .fn()
        .mockResolvedValueOnce(page('A', 2, 2))
        .mockResolvedValueOnce(page('B', 1, 2))
        .mockResolvedValueOnce(page('A', 1, 1))
      vi.stubGlobal('fetch', mock)
      const keys = await downloadKeyDates(
        githubRest(settings, 'demo'),
        'one/two',
      )
      expect(keys.keys?.[0]?.state).toBe('Dependabot older')
      expect(JSON.stringify(keys)).not.toContain('private')
      mock.mockResolvedValueOnce(Response.json({ total_count: 1, secrets: [] }))
      expect(
        (await downloadKeyDates(githubRest(settings, 'demo'), 'one/two')).keys,
      ).toBeNull()
    })
  })
})
