/** @file Test paired guidance trials. */

import {
  afterAll,
  describe,
  beforeEach,
  afterEach,
  it,
  vi,
  expect,
} from 'vitest'
import { defaults, experimentSchema } from '@commit-fit/domain'

describe('replay.ts', async () => {
  const mocks = {
    prepare: vi.fn(),
    acceptance: vi.fn(),
    implement: vi.fn(),
  }

  vi.doMock('./mastra/agents/implementer.js', () => ({
    implement: mocks.implement,
  }))

  vi.doMock('./manifest.js', async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    prepare: mocks.prepare,
  }))

  vi.doMock('./acceptance.js', () => ({ acceptance: mocks.acceptance }))

  const { replay } = await import('./replay.js')

  afterAll(() => {
    vi.doUnmock('./mastra/agents/implementer.js')
    vi.doUnmock('./manifest.js')
    vi.doUnmock('./acceptance.js')
    vi.resetModules()
  })

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('replay', () => {
    it('should execute paired Mastra workflows and check quality before savings', async () => {
      const task = {
        id: 'task',
        prompt: 'do it',
        files: ['x.js', 'old'],
        context: [],
      }
      const data = {
        task,
        commits: ['head'],
        initial: new Map([
          ['x.js', 'a'],
          ['old', 'gone'],
        ]),
        reference: new Map([['x.js', 'b']]),
      }
      const plan = {
        base: 'base',
        head: 'head',
        changed: ['x.js'],
        tasks: [data],
        pr: '1',
        repetitions: 2,
        maxSteps: 4,
        baseline: 'before',
        candidate: 'after',
      }
      mocks.prepare.mockReturnValue(plan)
      mocks.implement.mockImplementation(
        (_task: unknown, files: Map<string, string>, guide: string) => {
          expect(files.get('x.js')).toBe('a')
          files.set('x.js', 'b')
          files.delete('old')
          return Promise.resolve({
            completed: true,
            tools: { writeFile: 1 },
            failures: [],
            modelCalls: 1,
            toolCalls: 1,
            elapsedMs: 21,
            inputTokens: 12,
            outputTokens: 3,
            tokens: guide === 'before' ? 20 : 15,
          })
        },
      )
      /**
       * Execute the paired guidance fixture.
       * @param allow - Explicit Docker permission.
       * @returns Replay results.
       * @throws If authorization or validation fails.
       */
      const run = (allow = false) =>
        replay(
          '.',
          'task',
          defaults,
          { provider: 'local', model: 'example' },
          allow,
        )
      const result = await run()
      expect(
        experimentSchema.parse(result).results.map((r) => r.trials.length),
      ).toEqual([4])
      expect(result.results.map((r) => r.trials.map((t) => t.variant))).toEqual(
        [['baseline', 'candidate', 'candidate', 'baseline']],
      )
      expect(
        result.results.flatMap((r) => r.pairs.flatMap((p) => p.reductions))[0],
      ).toMatchObject({ metric: 'tokens', percent: 25 })
      mocks.implement.mockClear()
      mocks.prepare.mockReturnValue({
        ...plan,
        tasks: [data, { ...data, task: { ...task, id: 'second', check: {} } }],
      })
      await expect(run()).rejects.toThrow('allow-docker')
      expect(mocks.implement).toHaveBeenCalledTimes(0)
      mocks.prepare.mockReturnValue({
        ...plan,
        tasks: [{ ...data, task: { ...task, check: {} } }],
      })
      await expect(run()).rejects.toThrow('allow-docker')
      mocks.acceptance
        .mockReturnValueOnce(true)
        .mockReturnValueOnce(false)
        .mockReturnValueOnce(false)
        .mockReturnValueOnce(false)
        .mockReturnValue(true)
      await expect(run(true)).rejects.toThrow('Acceptance')
      await expect(run(true)).rejects.toThrow('Acceptance')
      expect((await run(true)).results.map((r) => r.oracle)).toEqual(['docker'])
      mocks.prepare.mockReturnValue(plan)
      mocks.implement.mockRejectedValueOnce(Error('agent stopped'))
      vi.spyOn(console, 'error').mockImplementation(() => {})
      await expect(run()).rejects.toThrow('did not complete')
    })
  })
})
