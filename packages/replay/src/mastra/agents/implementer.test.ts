/** @file Test Mastra harness events and usage reporting. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import type { LanguageModelV3StreamPart } from '@ai-sdk/provider'
import { MockLanguageModelV3 } from 'ai/test'
import { simulateReadableStream } from 'ai'
import { implement } from './implementer.js'

describe('implementer.ts', () => {
  const tokenCounts = {
    inputTokens: {
      total: 15,
      noCache: 15,
      cacheRead: 0,
      cacheWrite: 0,
    },
    outputTokens: { total: 4, text: 4, reasoning: 0 },
  }
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('implement', () => {
    it('should scope reads, edits and deletions to the trial', async () => {
      const task = {
        id: 'a',
        prompt: 'change',
        files: ['a.js', 'old'],
        context: ['readonly'],
      }
      const files = new Map([
        ['old', 'remove'],
        ['readonly', 'same'],
      ])
      const actions: [string, unknown][] = [
        ['readFile', { path: 'old' }],
        ['readFile', { path: 'missing' }],
        ['writeFile', { path: 'readonly', content: 'no' }],
        ['writeFile', { path: 'old', content: null }],
        ['writeFile', { path: 'a.js', content: 'hello' }],
      ]
      const model = new MockLanguageModelV3({
        /**
         * Simulate model streaming during a trial.
         * @returns Fixture stream response.
         */
        doStream: () => {
          const action = actions.shift()
          return Promise.resolve({
            stream: simulateReadableStream<LanguageModelV3StreamPart>({
              chunks: [
                ...(action
                  ? [
                      {
                        type: 'tool-call' as const,
                        toolCallId: 'tool' + String(actions.length),
                        toolName: action[0],
                        input: JSON.stringify(action[1]),
                      },
                    ]
                  : [
                      { type: 'text-start' as const, id: '1' },
                      { type: 'text-delta' as const, id: '1', delta: 'done' },
                      { type: 'text-end' as const, id: '1' },
                    ]),
                {
                  type: 'finish',
                  finishReason: {
                    unified: action ? 'tool-calls' : 'stop',
                    raw: 'stop',
                  },
                  usage: tokenCounts,
                },
              ],
            }),
          })
        },
      })
      const usage = await implement(
        task,
        files,
        'follow instructions',
        { provider: 'mock', model: 'example' },
        {
          maxSteps: 10,
          /** Supply the deterministic model without contacting a provider.
           * @returns Scripted model for the current trial.
           */
          factory: () => model,
        },
      )
      expect(usage).toMatchObject({
        modelCalls: 6,
        toolCalls: 5,
        tokens: 114,
        completed: true,
      })
      expect([...files]).toEqual([
        ['readonly', 'same'],
        ['a.js', 'hello'],
      ])
      await expect(
        implement(task, files, '', { provider: 'offline' }, { maxSteps: 2 }),
      ).rejects.toThrow('model')
    })
    it('should report controller failures and missing usage', async () => {
      const lifecycle: string[] = []
      vi.resetModules()
      vi.doMock('@mastra/core/agent-controller', () => ({
        AgentController: class {
          /**
           * Record harness initialization.
           * @returns Completed initialization.
           */
          init() {
            lifecycle.push('init')
            return Promise.resolve()
          }
          /**
           * Supply a controllable harness session.
           * @returns Session with simulated event and usage methods.
           */
          createSession() {
            lifecycle.push('session')
            return Promise.resolve({
              permissions: { setForTool: vi.fn() },
              /**
               * Emit an error and capture listener cleanup.
               * @param fn - Session event listener.
               * @returns Unsubscribe callback.
               */
              subscribe: (fn: (event: { type: string }) => void) => {
                fn({ type: 'error' })
                return () => lifecycle.push('unsubscribe')
              },
              sendMessage: vi.fn(),
              /**
               * Simulate unavailable usage data.
               * @returns Empty token counters.
               */
              getTokenUsage: () => ({
                promptTokens: 0,
                completionTokens: 0,
                totalTokens: 0,
              }),
            })
          }
          /**
           * Record harness disposal.
           * @returns Completed cleanup.
           */
          destroy() {
            lifecycle.push('destroy')
            return Promise.resolve()
          }
        },
      }))
      const { implement: run } = await import('./implementer.js')
      const usage = await run(
        { id: 'x', files: ['x'], context: [], prompt: 'a' },
        new Map(),
        'test',
        { model: 'test', provider: 'ollama' },
        { maxSteps: 3 },
      )
      expect(lifecycle).toEqual(['init', 'session', 'unsubscribe', 'destroy'])
      expect(usage.completed).toBe(false)
      expect(usage.tokens).toBeNull()
      vi.doUnmock('@mastra/core/agent-controller')
    })
  })
})
