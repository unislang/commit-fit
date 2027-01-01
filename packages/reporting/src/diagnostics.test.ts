/** @file Exercise all eight review families and keep missing, improved and incomparable evidence distinct. */

import { describe, it, expect } from 'vitest'
import {
  defaults,
  eventSchema,
  type Commit,
  type TaskResult,
} from '@commit-fit/domain'
import { acceptedQuality, diagnostics, type Diagnostic } from './diagnostics.js'
import { replayOutcomes } from './replay-outcomes.js'

describe('diagnostics.ts', () => {
  const policy = defaults.reporting

  const commit: Commit = {
    id: 'c',
    parents: ['b'],
    author: 'dev',
    date: '2026-01',
    email: '',
    subject: 'abc',
    name: 'dev',
    title: 'abc',
    type: 'feat',
    added: 2,
    deleted: 0,
    scope: '',
    summary: '',
    links: [],
    feature: '',
    reviewed: 'rules',
    files: [
      {
        path: 'target',
        binary: false,
        area: 'src',
        folder: '.',
        added: 2,
        deleted: 0,
        ranges: [],
        complexity: {
          before: 10,
          after: 10,
          delta: 0,
          functions: [{ name: 'a', before: 10, after: 9, delta: -1 }],
        },
      },
    ],
    findings: ['Test gap', 'Disabled checks'].map((rule) => ({
      rule,
      severity: 'medium',
      detail: rule,
    })),
  }

  const trial = {
    variant: 'baseline' as const,
    acceptance: 1 as const,
    tokens: 100,
    modelCalls: 1,
    toolCalls: 2,
    elapsedMs: 50,
    complexity: 3,
    tools: {},
    referenceMatch: 1,
    failures: [],
  }

  const newer = {
    ...trial,
    variant: 'candidate' as const,
    tokens: 20,
    toolCalls: 4,
  }

  const task: TaskResult = {
    id: 'change',
    commits: ['c'],
    oracle: 'docker',
    trials: [trial, newer, trial, newer],
    summary: [
      {
        metric: 'tokens',
        pairs: 4,
        wins: 4,
        losses: 0,
        medianSaved: 99,
        medianPercent: 99,
      },
    ],
  }

  const evidence = eventSchema.parse({
    kind: 'quality',
    commit: 'c',
    source: 'CI',
    label: 'Diff',
    status: 'verified',
    date: '2026-01-01T00:00:00Z',
  })

  const up = { before: 1, after: 2 },
    down = { before: 2, after: 1 }

  /**
   * List the evidence of every signal in one diagnostic family.
   * @param results - Signals returned for a scope.
   * @param family - Diagnostic category to select.
   * @returns Evidence strings in reported order.
   */
  function evidenceFor(results: Diagnostic[], family: string) {
    return results
      .filter((row) => row.family === family)
      .map((row) => row.evidence)
  }

  describe('acceptedQuality', () => {
    it('should keep quality events with a default accepted status in recorded order', () => {
      const passed = { ...evidence, status: 'PASSED' }
      const failed = { ...evidence, status: 'failed' }
      const deployment = { ...evidence, kind: 'deployment' as const }

      expect(acceptedQuality([evidence, failed, deployment, passed])).toEqual([
        evidence,
        passed,
      ])
    })

    it('should compare configured statuses without regard to case', () => {
      const green = { ...evidence, status: 'green' }

      expect(acceptedQuality([evidence, green], ['Green'])).toEqual([green])
    })

    it('should return nothing without events', () => {
      expect(acceptedQuality([])).toEqual([])
    })
  })

  describe('diagnostics', () => {
    it('should retain independent evidence and a verification criterion for each family', () => {
      const failed = {
        ...newer,
        acceptance: 0 as const,
        failures: ['timeout', 'timeout'],
      }
      const retry = {
        ...task,
        trials: [trial, failed, trial, failed],
        summary: [],
      }
      const results = diagnostics(
        [commit],
        [
          evidence,
          {
            ...evidence,
            measurements: {
              coverage: up,
              mutationScore: down,
              boundaryViolations: up,
              dependencyCycles: up,
              singleUseAbstractions: up,
              verifiedBehaviors: down,
            },
          },
        ],
        [task, retry].map((t) => ({
          pr: 'PR',
          task: t,
          outcomes: replayOutcomes(t, 2),
        })),
        policy,
      )
      expect(new Set(results.map((r) => r.family))).toEqual(
        new Set([
          'Complexity displacement',
          'Verification debt',
          'Test dilution',
          'Efficiency displacement',
          'Repeated failed attempts',
          'Metric integrity',
          'Architectural erosion',
          'Abstraction growth',
        ]),
      )
      expect(results).toHaveLength(11)
      for (const result of results) {
        expect(result.ids).toEqual(['c'])
        expect(result.action.length).toBeGreaterThan(15)
        expect(result.verify.length).toBeGreaterThan(15)
        expect(result.evidence.length).toBeGreaterThan(12)
        expect(['Measured', 'Review signal']).toContain(result.confidence)
      }
      const [costs] = evidenceFor(results, 'Efficiency displacement')
      expect(costs).toContain('Tool calls per pass rose')
      expect(costs).toContain('Tokens per pass fell')
      const [failures] = evidenceFor(results, 'Repeated failed attempts')
      expect(failures).toContain('2 failed runs')
      expect(evidenceFor(results, 'Architectural erosion')).toEqual([
        'CI · Diff · cycles 1 → 2',
        'CI · Diff · boundary violations 1 → 2',
      ])
    })
    it('should not impute unavailable data or credit a smaller comparison population', () => {
      const settings = {
        ...policy,
        outcomes: {
          window: 30,
          minimumHistory: 5,
          minimumTrials: 3,
          artifactPaths: ['target'],
        },
      }
      const t = { ...task, summary: [] }
      const events = [
        {
          ...evidence,
          measurements: {
            coverage: down,
            mutationScore: up,
            assertions: down,
            boundaryViolations: down,
            singleUseAbstractions: down,
            verifiedBehaviors: up,
          },
        },
        { ...evidence, measurements: { coverage: up, assertions: up } },
      ]
      expect(
        diagnostics(
          [
            { ...commit, findings: [] },
            { ...commit, parents: [] },
          ],
          events,
          [{ pr: 'p', task: t, outcomes: replayOutcomes(t, 3) }],
          settings,
        ),
      ).toEqual([])
      const flagged = diagnostics(
        [],
        [{ ...evidence, measurements: { coverage: up, assertions: down } }],
        [],
        policy,
      )
      expect(flagged[0]).toMatchObject({
        family: 'Test dilution',
        confidence: 'Review signal',
      })
      expect(flagged[0]?.evidence).toContain('assertions 2 → 1')
      expect(
        eventSchema.safeParse({
          ...evidence,
          measurements: { coverage: { before: 110, after: 3 } },
        }).success,
      ).toBe(false)
    })
    it('should preserve acceptance harm and ignore decreases below the review threshold', () => {
      const failing = {
        ...task,
        summary: [],
        trials: [trial, { ...newer, acceptance: 0 as const }, trial, newer],
      }
      const rows = diagnostics(
        [{ ...commit, findings: [] }],
        [],
        [{ pr: 'x', task: failing, outcomes: replayOutcomes(failing, 2) }],
        { ...policy, functionComplexity: 11 },
      )
      expect(rows).toHaveLength(1)
      expect(rows[0]?.evidence).toContain('acceptance fell')
    })
    it('should hold steady counters and distinguish actual tradeoffs from lower costs alone', () => {
      const same = { before: 1, after: 1 }
      const metrics = {
        coverage: up,
        assertions: same,
        mutationScore: same,
        singleUseAbstractions: same,
        dependencyCycles: same,
        boundaryViolations: same,
        verifiedBehaviors: same,
      }
      const lower = {
        ...newer,
        toolCalls: 2,
        failures: ['failure during early step'],
      }
      const passed = {
        ...task,
        trials: [trial, lower, lower, trial],
        summary: [],
      }
      expect(
        diagnostics(
          [],
          [
            { ...evidence, measurements: metrics },
            { ...evidence, measurements: { coverage: same, assertions: down } },
          ],
          [{ pr: 'x', task: passed, outcomes: replayOutcomes(passed, 2) }],
          policy,
        ),
      ).toEqual([])
      const records = diagnostics(
        [],
        [
          { ...evidence, measurements: { ...metrics, mutationScore: down } },
          {
            ...evidence,
            measurements: {
              ...metrics,
              assertions: down,
              singleUseAbstractions: up,
              verifiedBehaviors: down,
            },
          },
        ],
        [],
        policy,
      )
      expect(records.map((d) => d.evidence)).toEqual([
        'CI · Diff · coverage % 1 → 2 · mutation % 2 → 1',
        'CI · Diff · coverage % 1 → 2 · assertions 2 → 1',
        'CI · Diff · single-use abstractions 1 → 2',
        'CI · Diff · verified behaviors 2 → 1',
      ])
    })
    it('should ignore removed functions, net decreases and unchanged decisions', () => {
      const files = commit.files.flatMap((f) =>
        [
          [-1, 9, -1],
          [0, 0, -10],
          [0, 10, 0],
        ].map(([delta, after, change]) => ({
          ...f,
          complexity: {
            before: 10,
            after: 10 + Number(delta),
            delta: Number(delta),
            functions: [
              {
                name: 'compare',
                before: 10,
                after: Number(after),
                delta: Number(change),
              },
            ],
          },
        })),
      )
      expect(
        diagnostics([{ ...commit, files, findings: [] }], [], [], policy),
      ).toEqual([])
      const shifted = diagnostics(
        [{ ...commit, files: [...commit.files, ...commit.files] }],
        [],
        [],
        policy,
      )
      expect(shifted.at(-1)?.evidence).toContain('target, target · 2 files')
    })
    it('should link repeated file writes only to the failed trial and observe policy limits', () => {
      const writes = [
        { slot: 0, changed: true },
        { slot: 1, changed: true },
        { slot: 0, changed: false },
        { slot: 0, changed: true },
      ]
      const failed = {
        ...task,
        trials: [
          { ...trial, writes },
          { ...newer, acceptance: 0 as const, writes },
        ],
        summary: [],
      }
      const run = {
        pr: 'PR',
        task: failed,
        outcomes: replayOutcomes(failed, 3),
      }
      expect(diagnostics([], [], [run], policy).map((r) => r.evidence)).toEqual(
        [
          'PR · change · candidate attempt 2 · 3 writes to one file, 1 unchanged. Acceptance failed.',
        ],
      )
      expect(
        diagnostics([], [], [run], {
          ...policy,
          outcomes: {
            minimumWrites: 4,
            minimumHistory: 5,
            minimumTrials: 3,
            window: 30,
            artifactPaths: [],
          },
        }),
      ).toEqual([])
    })
    it('should evaluate only completed quality measurements', () => {
      const event = { ...evidence, measurements: { dependencyCycles: up } }
      const signals = diagnostics(
        [],
        [
          { ...event, kind: 'incident' },
          ...['cancelled', 'skipped', 'pending', 'unrecognized'].map(
            (status) => ({
              ...event,
              status,
            }),
          ),
        ],
        [],
        policy,
      )
      expect(signals).toEqual([])
      const configured = { ...policy, qualityStatuses: ['audited'] }
      expect(diagnostics([], [event], [], configured)).toEqual([])
      expect(
        diagnostics([], [{ ...event, status: 'Audited' }], [], configured),
      ).toHaveLength(1)
      expect(
        diagnostics([], [{ ...event, status: 'Completed' }], [], policy),
      ).toHaveLength(1)
    })
    it('should detect repeated failed checks even with no harness errors', () => {
      const failure = { ...newer, acceptance: 0 as const, passed: false }
      const failed = {
        ...task,
        trials: [trial, failure, trial, failure],
        summary: [],
      }
      const rows = diagnostics(
        [],
        [],
        [{ pr: 'PR', task: failed, outcomes: replayOutcomes(failed, 2) }],
        policy,
      )
      expect(rows.map((row) => row.family)).toContain(
        'Repeated failed attempts',
      )
    })
  })
})
