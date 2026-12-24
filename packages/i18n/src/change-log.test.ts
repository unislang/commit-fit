/** @file Verify that the change log catalog is part of the bundled messages. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { changeLogMessages } from './change-log.js'
import { messages } from './messages.js'

describe('change-log.ts', () => {
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('changeLogMessages', () => {
    it.each(Object.keys(changeLogMessages))(
      'should bundle %s into the shared catalog',
      (key) => {
        expect(Object.hasOwn(messages, key)).toBe(true)
      },
    )
  })
})
