/** @file Verify the vitest configuration contract. */
import { describe, it, expect } from 'vitest'
import config from './vitest.mutation.config.js'
describe('vitest.mutation.config.ts', () => {
  describe('configuration', () => {
    it('should mutate the modules covered by the paired comparison suite', () => {
      expect(config.test?.include).toContain(
        'packages/domain/src/paired.test.ts',
      )
    })
  })
})
