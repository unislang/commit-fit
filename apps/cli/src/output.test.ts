/** @file Verify result writers preserve text, JSON and table shapes. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { createOutput } from './output.js'

describe('output.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('createOutput', () => {
    it('should print one intact document per write and leaves tabular data structured', () => {
      const sink = { log: vi.fn(), table: vi.fn() }
      const writer = createOutput(sink)
      const graph = 'flowchart LR\n  a --> b'
      const rows = [{ path: 'a\nb.ts', hits: 0 }]
      writer.write(graph)
      writer.json(rows)
      writer.table(rows)
      expect(sink.log.mock.calls).toEqual([
        [graph],
        [JSON.stringify(rows, null, 2)],
      ])
      expect(sink.table).toHaveBeenCalledExactlyOnceWith(rows)
    })
  })
})
