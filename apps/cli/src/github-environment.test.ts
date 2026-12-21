/** @file Test credential selection and child environment isolation. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { githubSchema } from '@commit-fit/domain'
import { githubEnvironment } from './github-environment.js'

describe('github-environment.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('githubEnvironment', () => {
    it('should read only the configured token, prefers shell credentials and never loads dotenv globally', (t) => {
      const dir = mkdtempSync(join(tmpdir(), 'fit-env-'))
      t.onTestFinished(() => {
        rmSync(dir, { recursive: true, force: true })
      })
      const cwd = vi.spyOn(process, 'cwd').mockReturnValue(dir)
      t.onTestFinished(() => {
        cwd.mockRestore()
      })
      const file = join(dir, '.env')
      const config = githubSchema.parse({ auth: 'token' })
      expect(() => githubEnvironment(config, false, {})).toThrow('Missing')
      expect(() =>
        githubEnvironment({ ...config, envFile: file }, false, {}),
      ).toThrow('Cannot read')
      writeFileSync(
        file,
        'GITHUB_TOKEN="local-demo" # comment\nMY_TEAM_KEY=custom-demo\nUNRELATED_KEY=ignored\nGH_ENTERPRISE_TOKEN=server-demo',
      )
      const token = githubEnvironment(config, false, {})
      expect(token).toEqual({ GH_TOKEN: 'local-demo' })
      expect(
        githubEnvironment(
          { ...config, envFile: file, hostname: 'code.example.org' },
          false,
          {},
        ),
      ).toEqual({ GH_ENTERPRISE_TOKEN: 'server-demo' })
      const custom = { ...config, envFile: file, tokenEnv: 'MY_TEAM_KEY' }
      expect(githubEnvironment(custom, false, {})).toEqual({
        GH_TOKEN: 'custom-demo',
      })
      const env = { GH_TOKEN: 'ignored', MY_TEAM_KEY: 'shell', PATH: 'normal' }
      expect(githubEnvironment(custom, false, env)).toEqual({
        GH_TOKEN: 'shell',
        PATH: 'normal',
      })
      expect(githubEnvironment(custom, true, env)).toEqual({ PATH: 'normal' })
      expect(
        githubEnvironment({ ...custom, auth: 'oauth' }, false, env),
      ).toEqual({
        PATH: 'normal',
      })
      expect(env.GH_TOKEN).toBe('ignored')
    })
    it('should handle host-specific aliases, disabled files, malformed tokens and missing credentials', () => {
      const config = githubSchema.parse({ envFile: false })
      expect(githubEnvironment(config, false, {})).toEqual({})
      expect(() =>
        githubEnvironment({ ...config, auth: 'token' }, false, {}),
      ).toThrow('Missing GitHub token')
      expect(() =>
        githubEnvironment(config, false, { GH_TOKEN: 'a\nb' }),
      ).toThrow('Invalid')
      for (const hostname of ['org.ghe.com', 'github.localhost'])
        expect(
          githubEnvironment({ ...config, hostname }, false, {
            GITHUB_TOKEN: 'cloud',
            GH_ENTERPRISE_TOKEN: 'server',
          }),
        ).toEqual({ GH_TOKEN: 'cloud' })
      expect(
        githubEnvironment({ ...config, hostname: 'code.example.org' }, false, {
          GITHUB_TOKEN: 'cloud',
        }),
      ).toEqual({})
    })
  })
})
