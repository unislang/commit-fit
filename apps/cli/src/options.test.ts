/** @file Test global option resolution. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { Command } from 'commander'
import { paths } from './options.js'

describe('options.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('paths', () => {
    it('should preserve spaces in paths', () => {
      const cli = new Command()
        .option('--repo <path>')
        .option('--out <path>')
        .parse(['--repo', 'a repo', '--out', 'an output'], { from: 'user' })
      expect(paths(cli)).toMatchObject({ repo: 'a repo', out: 'an output' })
    })
    it('should fall back to the environment and then settings', (t) => {
      t.onTestFinished(() => {
        vi.unstubAllEnvs()
      })
      vi.stubEnv('COMMIT_FIT_OUT', undefined)
      expect(paths(new Command()).out).toBe('.commit-fit')
      vi.stubEnv('COMMIT_FIT_OUT', './reports')
      expect(paths(new Command()).out).toBe('./reports')
    })
  })
})
