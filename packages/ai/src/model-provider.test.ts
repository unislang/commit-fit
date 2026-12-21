/** @file Test model endpoint restrictions and credentials. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { compatibleModel } from './model-provider.js'
import { reviewer } from './mastra/agents/patch-reviewer.js'

describe('model-provider.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('compatibleModel', () => {
    it('should require a valid endpoint and explicit credentials for custom profiles', (t) => {
      const base = { provider: 'private', model: 'test' }
      const local = { ...base, url: 'http://localhost:9999/api' }
      expect(() => compatibleModel(base)).toThrow('No endpoint')
      for (const url of [
        'http://user:secret@localhost',
        'http://localhost?token=x',
        'http://localhost#x',
      ])
        expect(() => compatibleModel({ ...base, url })).toThrow(/plain/)
      expect(() =>
        compatibleModel({
          ...base,
          url: 'http://example.org',
          allowRemote: true,
        }),
      ).toThrow(/loopback/)
      expect(
        compatibleModel({
          ...base,
          url: 'https://example.org',
          allowRemote: true,
        }).modelId,
      ).toBe('test')
      const keyEnv = 'COMMIT_FIT_TEST_UNSET'
      vi.stubEnv(keyEnv, undefined)
      t.onTestFinished(() => {
        vi.unstubAllEnvs()
      })
      expect(() => compatibleModel({ ...local, keyEnv })).toThrow(/credential/)
      vi.stubEnv(keyEnv, 'test')
      expect(compatibleModel({ ...local, keyEnv }).modelId).toBe('test')
    })
  })

  describe('reviewer', () => {
    it('should accept a custom AI SDK factory', () => {
      const create = vi.fn(() =>
        compatibleModel({ provider: 'ollama', model: 'custom' }),
      )
      expect(
        typeof reviewer({ provider: 'other', model: 'test' }, create),
      ).toBe('function')
      expect(create).toHaveBeenCalledExactlyOnceWith({
        provider: 'other',
        model: 'test',
      })
    })
  })
})
