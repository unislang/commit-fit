/** @file Test graph compilation and binding failures. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { compile } from './compile.js'
import type { Word } from './word.js'

describe('compile.ts', () => {
  /**
   * Construct a word with required string contracts.
   * @param id - Word ID.
   * @param input - Input names.
   * @param output - Output names.
   * @returns Test word with a registration spy.
   */
  function block(id: string, input: string[], output: string[]): Word {
    /**
     * Create a required string property contract.
     * @param names - Field names.
     * @returns JSON object schema.
     */
    const fields = (names: string[]) => ({
      type: 'object' as const,
      properties: Object.fromEntries(
        names.map((name) => [name, { type: 'string' }]),
      ),
      required: names,
    })
    return {
      id,
      inputSchema: fields(input),
      outputSchema: fields(output),
      register: vi.fn(),
    }
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('compile', () => {
    it('should infer boundaries and pulls selected fields from separate producers', () => {
      const a = block('a', ['request'], ['text', 'unused'])
      const b = block('b', ['text', 'optional'], ['score'])
      b.inputSchema.required = ['text']
      const [graph] = compile(
        [a, b],
        [
          {
            kind: 'paragraph',
            id: 'join',
            sequence: ['a', 'b'],
            returns: ['score', 'text'],
          },
        ],
      )
      expect(graph?.inputSchema).toEqual(a.inputSchema)
      expect(graph?.outputSchema.required).toEqual(['score', 'text'])
      expect(graph?.graph[1]).toMatchObject({
        type: 'mapping',
        mapConfig: JSON.stringify({ text: { step: 'a', path: 'text' } }),
      })
    })
    it('should reject invalid graphs before execution', () => {
      const a = block('a', ['text'], ['text'])
      const b = block('b', ['text'], ['text'])
      const c = block('c', ['text'], ['score'])
      /**
       * Compile a test sequence against the fixture catalog.
       * @param sequence - Ordered operations.
       * @param kind - Composition level.
       * @param id - Definition ID.
       * @returns Compiled graph collection.
       * @throws For invalid test graphs.
       */
      const check =
        (sequence: unknown, kind = 'paragraph', id = 'join') =>
        () =>
          compile([a, b, c], [{ id, kind, sequence }])
      expect(check(['missing'])).toThrow('unknown')
      expect(check(['a', 'a'])).toThrow('Duplicate call')
      expect(check(['a'], 'story')).toThrow('cannot contain')
      expect(check(['a'], 'page', 'a')).toThrow('Duplicate block')
      expect(check(['a', 'b', 'c'])).toThrow('ambiguous')
      expect(
        check(['a', 'b', { use: 'c', bind: { text: 'a.text' } }]),
      ).not.toThrow()
      expect(check(['c', { use: 'a', bind: { text: 'c.wrong' } }])).toThrow(
        'missing source',
      )
      expect(check([{ use: 'a', bind: {} }])).toThrow('First call')
      expect(check(['a', { use: 'b', bind: { wrong: 'a.text' } }])).toThrow(
        'Unknown binding',
      )
      a.outputSchema.required = []
      expect(check(['a', 'b'])).toThrow('Optional')
    })
  })
})
