/** @file Verify that the change log catalog is part of the bundled messages. */

import { describe, expect, it } from 'vitest'
import { changeLogMessages } from './change-log.js'
import { messages } from './messages.js'

describe('change-log.ts', () => {
  describe('changeLogMessages', () => {
    it.each(Object.keys(changeLogMessages))(
      'should bundle %s into the shared catalog',
      (key) => {
        expect(Object.hasOwn(messages, key)).toBe(true)
      },
    )
  })
})
