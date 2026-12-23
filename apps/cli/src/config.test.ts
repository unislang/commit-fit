/** @file Test configuration precedence and provider selection. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { loadSettings, resolveReview } from './config.js'
import { settingsSchema } from '@commit-fit/domain'

describe('config.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('loadSettings', () => {
    it('should resolve files, environment and flags in precedence order', (t) => {
      const folder = mkdtempSync(join(tmpdir(), 'commit-fit-config-'))
      const file = join(folder, 'settings.json')
      t.onTestFinished(() => {
        vi.unstubAllEnvs()
        rmSync(folder, { recursive: true, force: true })
      })
      vi.stubEnv('COMMIT_FIT_CONFIG', file)
      writeFileSync(
        file,
        '\uFEFF' +
          JSON.stringify({
            provider: 'lab',
            providers: {
              lab: {
                url: 'http://localhost:9876/api',
                model: 'test',
                temperature: 0.3,
                keyEnv: 'TOKEN',
                timeoutMs: 321,
                maxDiffChars: 11,
              },
            },
          }),
      )
      const settings = loadSettings()
      expect(resolveReview(settings, {}, {})).toMatchObject({
        ...settings.providers.lab,
        provider: 'lab',
        allowRemote: false,
      })
      const env = {
        COMMIT_FIT_PROVIDER: 'lab',
        COMMIT_FIT_MODEL: 'env',
        COMMIT_FIT_URL: 'http://localhost:9090',
        COMMIT_FIT_KEY_ENV: 'TEAM_KEY',
      }
      expect(resolveReview(settings, {}, env)).toMatchObject({
        model: 'env',
        url: env.COMMIT_FIT_URL,
        keyEnv: 'TEAM_KEY',
      })
      expect(
        resolveReview(
          settings,
          {
            provider: 'ollama',
            model: 'flag',
            url: 'http://localhost:123',
            keyEnv: 'KEY',
          },
          env,
        ),
      ).toEqual({
        provider: 'ollama',
        model: 'flag',
        url: 'http://localhost:123',
        keyEnv: 'KEY',
        allowRemote: false,
      })
      expect(resolveReview(settings, { provider: 'offline' }, env)).toEqual({
        provider: 'offline',
      })
      expect(() =>
        resolveReview(settingsSchema.parse({ provider: 'missing' }), {}, {}),
      ).toThrow(/model/)
      writeFileSync(file, '{')
      expect(() => loadSettings(file)).toThrow(/Invalid JSON/)
      writeFileSync(file, '{"analysis":{"testGap":-1}}')
      expect(() => loadSettings(file)).toThrow(/analysis.testGap/)
    })
  })

  describe('resolveReview', () => {
    it('should use offline mode by default', () => {
      expect(resolveReview(loadSettings(''), {}, {})).toEqual({
        provider: 'offline',
      })
    })
  })
})
