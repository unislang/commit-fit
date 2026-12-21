/** @file Require both singular and plural phrases in both catalogs. */
import { describe, it, beforeEach, afterEach, expect, vi } from 'vitest'
import { counts } from './counts.js'
describe('counts.ts', () => {
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)
  describe('counts', () => {
    it.each(Object.entries(counts))(
      'should declare both forms of %s',
      (_name, variants) => {
        for (const variant of variants)
          expect(variant).toMatch(/one \{# .+\} other \{# .+\}/u)
      },
    )
  })
})
