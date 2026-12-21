/** @file Test external evidence validation and scope. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Report } from '@commit-fit/domain'
import { analyze } from '@commit-fit/analysis'
import { attachEvidence } from './evidence.js'

describe('evidence.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('attachEvidence', () => {
    it('should check provenance and excludes generated code from imported experiments', (t) => {
      const directory = mkdtempSync(join(tmpdir(), 'cf-import-'))
      t.onTestFinished(() => {
        rmSync(directory, { recursive: true, force: true })
      })
      const evidence = join(directory, 'events.json'),
        replay = join(directory, 'replay.json')
      const report: Report = {
        head: 'a',
        generated: 'now',
        repo: 'x',
        commits: [],
        profiles: [],
        provider: 'offline',
      }
      attachEvidence(report, {})
      writeFileSync(
        evidence,
        JSON.stringify([
          {
            commit: 'a',
            label: 'T-1',
            kind: 'task',
            source: 'Tracker',
            date: '2026-01-01T00:00:00Z',
            status: 'done',
          },
        ]),
      )
      const usage = {
        tokens: 1,
        toolCalls: 0,
        tools: {},
        failures: [],
        elapsedMs: 1,
        complexity: null,
        referenceMatch: 1,
        modelCalls: 1,
        acceptance: 1,
        edits: ['secret'],
      }
      writeFileSync(
        replay,
        JSON.stringify({
          pr: '1',
          head: 'a',
          base: 'b',
          model: 'm',
          provider: 'p',
          generated: 'now',
          baselineHash: 'xx',
          candidateHash: 'yy',
          results: [
            {
              id: 'task',
              oracle: 'docker',
              commits: ['a'],
              summary: [],
              trials: ['baseline', 'candidate'].map((variant) => ({
                ...usage,
                variant,
              })),
            },
          ],
        }),
      )
      expect(() => {
        attachEvidence(report, { evidence })
      }).toThrow('outside')
      expect(() => {
        attachEvidence(report, { replayReport: [replay] })
      }).toThrow('overlap')
      report.commits = [
        analyze({
          id: 'a',
          parents: [],
          date: '',
          subject: '',
          message: '',
          name: 'a',
          email: 'b',
          diff: '',
          files: [],
        }),
      ]
      const result = attachEvidence(Object.freeze(report), {
        evidence,
        replayReport: [replay],
      })
      expect(result.evidence).toHaveLength(1)
      expect(JSON.stringify(result.experiments)).not.toContain('secret')
      expect(report.evidence).toBeUndefined()
    })
  })
})
