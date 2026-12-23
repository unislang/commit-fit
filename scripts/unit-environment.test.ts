/** @file Prove sync and async filesystem users share only the virtual volume. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { vol } from 'memfs'
describe('unit-environment.ts', () => {
  const name = 'mock-only.txt'
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)
  describe('beforeEach', () => {
    it('should expose an empty virtual working directory', () => {
      expect(existsSync('package.json')).toBe(false)
      expect(existsSync(name)).toBe(false)
    })
    it('should route sync and async operations to the same memory volume', async () => {
      vol.writeFileSync(name, 'first')
      expect(readFileSync(name, 'utf8')).toBe('first')
      writeFileSync(name, 'second')
      await expect(readFile(name, 'utf8')).resolves.toBe('second')
      expect(vol.readFileSync(name, 'utf8')).toBe('second')
    })
  })
})
