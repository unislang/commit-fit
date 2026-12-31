/** @file Test workspace defaults and invalid settings. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { settingsSchema, defaults } from './settings.js'

describe('settings.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('settingsSchema.parse', () => {
    it.each([
      ['http://localhost:11434/v1', true],
      ['https://api.example.org/v1', true],
      ['ftp://localhost/v1', false],
      ['https://user@example.org/v1', false],
      ['https://:secret@example.org/v1', false],
      ['https://example.org/v1?key=1', false],
      ['https://example.org/v1#models', false],
    ])('should validate the provider URL %s as %s', (url, valid) => {
      expect(
        settingsSchema.safeParse({ providers: { local: { url } } }).success,
      ).toBe(valid)
    })

    it('should measure JavaScript, TypeScript, Python and Go by default', () => {
      const rules = defaults.analysis.complexity.languages.map((rule) => [
        rule.syntax,
        rule.match,
        Object.keys(rule).length,
      ])
      expect(rules).toEqual([
        ['jsx', '**/*.{js,mjs,cjs,jsx}', 2],
        ['ts', '**/*.{ts,mts,cts}', 2],
        ['tsx', '**/*.tsx', 2],
        ['python', '**/*.py', 2],
        ['go', '**/*.go', 2],
      ])
    })

    it('should reject a language without a parser', () => {
      expect(
        settingsSchema.safeParse({
          analysis: {
            complexity: { languages: [{ match: '**/*.rb', syntax: 'ruby' }] },
          },
        }).success,
      ).toBe(false)
    })

    it('should preserve defaults and respect explicit empty arrays', () => {
      const conf = settingsSchema.parse({
        analysis: { code: [], folderDepth: 3 },
        ranges: { files: [0, 10, 20] },
      })
      expect(conf.analysis.code).toEqual([])
      expect(conf.analysis.pairing).toEqual(defaults.analysis.pairing)
      expect(conf.ranges.lines).toEqual(defaults.ranges.lines)
      expect(conf.provider).toBe('offline')
      expect(conf.github).toMatchObject({
        auth: 'auto',
        cloneIntervalMs: 1000,
        cloneTimeoutMs: 0,
        hostname: 'github.com',
        repositories: [],
      })
    })
    it.each([
      { unknown: true },
      { cache: { directory: '' } },
      { cache: { directory: '.store', ttlHours: 0 } },
      { cache: { directory: '.store', lockTimeoutMs: 0 } },
      { github: { apiIntervalMs: -1 } },
      { github: { token: 'not-allowed' } },
      { github: { cloneIntervalMs: -1 } },
      { github: { cloneTimeoutMs: 2147483648 } },
      { github: { retries: 6 } },
      { github: { maxRetryAfterSeconds: -1 } },
      { github: { tokenEnv: 'not valid' } },
      { github: { repositories: ['one/two/three'] } },
      { github: { hostname: 'token@domain/path' } },
      { analysis: { testGap: 0 } },
      { ranges: { lines: [5, 5] } },
      { ranges: { files: [5, 1] } },
      { providers: { local: { apiKey: 'secret' } } },
    ])('should reject invalid settings', (data) => {
      expect(settingsSchema.safeParse(data).success).toBe(false)
    })
  })
})
