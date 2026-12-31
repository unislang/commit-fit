/** @file Validate every bundled pair before distributing the dashboard. */
import { describe, it, beforeEach, afterEach, expect, vi } from 'vitest'
import { messages } from './messages.js'
import { IntlMessageFormat } from 'intl-messageformat'
describe('messages.ts', () => {
  /**
   * Collect argument names while excluding literal text and plural markers.
   * @param message - Compiled catalog entry.
   * @returns Sorted placeholders for cross-locale comparison.
   */
  function placeholders(message: IntlMessageFormat) {
    return message
      .getAst()
      .flatMap((node) => (node.type && 'value' in node ? [node.value] : []))
      .sort()
  }
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)
  describe('messages', () => {
    it.each(Object.entries(messages))(
      'should compile both translations of %s with matching arguments',
      (_key, [en, es]) => {
        const first = new IntlMessageFormat(en, 'en')
        const second = new IntlMessageFormat(es, 'es')
        expect(placeholders(second)).toEqual(placeholders(first))
      },
    )
  })
})
