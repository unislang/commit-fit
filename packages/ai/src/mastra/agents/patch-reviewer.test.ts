/** @file Test Mastra patch review against compatible endpoints. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import assert from 'node:assert/strict'
import { reviewer } from '@commit-fit/ai'

describe('patch-reviewer.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('reviewer', () => {
    it('should reject missing models and non-loopback servers', () => {
      for (const provider of ['lmstudio', 'ollama'] as const) {
        assert.throws(() => reviewer({ provider }), /model/)
        assert.equal(typeof reviewer({ provider, model: 'local' }), 'function')
        for (const url of ['https://example.org', 'ftp://localhost'])
          assert.throws(
            () => reviewer({ provider, model: 'x', url }),
            /loopback/,
          )
      }
    })
    it('should surface provider errors without leaking generated text', async () => {
      vi.stubEnv('COMMIT_FIT_KEY', 'test-key')
      vi.resetModules()
      vi.doMock('@mastra/core/agent', () => ({
        Agent: class {
          /**
           * Simulate a Mastra generation failure.
           * @returns Rejected review outcome.
           */
          generate() {
            return Promise.resolve({ error: new Error('provider down') })
          }
        },
      }))
      const { reviewer: create } = await import('./patch-reviewer.js')
      const call = create({ provider: 'lmstudio', model: 'local' })
      await expect(call({ subject: 'a', diff: 'b' })).rejects.toThrow(
        'Model review failed',
      )
      vi.unstubAllEnvs()
    })
  })
})
