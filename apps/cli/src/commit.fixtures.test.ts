/** @file Test the analyzed feature commit fixture. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { featureCommit } from './commit.fixtures.js'

describe('commit.fixtures.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('featureCommit', () => {
    it.each(['a@example.com', 'A@example.com'])(
      'should attribute the change to %s',
      (email) => {
        expect(featureCommit(email)).toMatchObject({
          id: 'c1',
          email,
          type: 'feat',
          added: 3,
          deleted: 1,
          files: [{ path: 'src/a.ts', added: 3, deleted: 1 }],
        })
      },
    )
  })
})
