/** @file Verify worker input order, lookup and sealing. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { roleReader } from './role-worker.js'
import { analyze } from '@commit-fit/analysis'
import type { View } from '@commit-fit/domain'

describe('role-worker.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('roleReader', () => {
    it('should seal the appended snapshot before answering the first query', () => {
      const receive = roleReader()
      const view: View = { name: 'Delivery', description: '', panels: ['work'] }
      const read = { kind: 'read' as const, ids: ['id'], view }
      expect(() => receive(read)).toThrow('Missing')
      const open = {
        kind: 'open' as const,
        report: {
          repo: 'demo',
          head: 'id',
          generated: 'today',
          provider: 'local',
          profiles: [],
          commits: [],
        },
      }
      receive(open)
      expect(() => receive(open)).toThrow('Duplicate')
      const row = analyze({
        id: 'id',
        parents: [],
        email: '',
        date: 'now',
        message: '',
        name: '',
        subject: 'test',
        files: [],
        diff: '',
      })
      const block = { kind: 'append' as const, rows: [row] }
      const files = {
        kind: 'files' as const,
        id: row.id,
        files: [
          {
            path: 'late.ts',
            project: 'web',
            language: 'TS',
            folder: '.',
            area: 'src',
            binary: false,
            added: 1,
            deleted: 0,
            ranges: '[]',
          },
        ],
      }
      expect(() => receive(files)).toThrow('continuation')
      receive(block)
      expect(() => receive(block)).toThrow('Duplicate revision')
      receive(files)
      expect(
        receive({ ...read, view: { ...view, panels: ['impact'] } }),
      ).toHaveProperty('panels.impact[0].label', 'late.ts')
      const impact = { ...read, view: { ...view, panels: ['impact' as const] } }
      expect(
        receive({ ...impact, scope: { project: 'web', language: 'Python' } }),
      ).toHaveProperty('panels.impact', [])
      expect(
        receive({ ...impact, scope: { project: 'web', language: 'TS' } }),
      ).toHaveProperty('panels.impact[0].label', 'late.ts')
      expect(
        receive({ ...impact, scope: { project: '', language: '' } }),
      ).toHaveProperty('nonMerge', 1)
      expect(receive(read)).toHaveProperty('panels.work[0].ids', ['id'])
      expect(() => receive(block)).toThrow('sealed')
      expect(() => receive({ ...read, ids: ['missing'] })).toThrow('Unknown')
    })
  })
})
