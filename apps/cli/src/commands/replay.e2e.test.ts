/** @file Test PR replay through a loopback model endpoint. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { execFile, execFileSync } from 'node:child_process'
import { promisify } from 'node:util'
import { createServer, type ServerResponse } from 'node:http'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { experimentSchema, verifyPairs } from '@commit-fit/domain'
import { ok as assertFixture } from 'node:assert/strict'

describe('replay.ts', () => {
  /**
   * Return the next tool call for each variant. The baseline reads first while the candidate uses its guidance.
   * @param body - Captured prompt and tool transcript.
   * @param turn - Request number used for the simulated tool call.
   * @returns Stream delta and whether the edit has been saved.
   */
  function reply(body: string, turn: number) {
    const done = body.includes('saved')
    if (done) return { delta: { role: 'assistant', content: 'Done' }, done }
    const call = {
      index: 0,
      id: `t${turn.toString()}`,
      type: 'function',
      function: nextTool(body),
    }
    return { delta: { role: 'assistant', tool_calls: [call] }, done }
  }

  /**
   * Write the implementation each variant settles on.
   * @param candidate - Whether the prompt carries the candidate guidance.
   * @returns Module source for the edit.
   */
  function solution(candidate: boolean) {
    return candidate
      ? 'module.exports=n=>Math.max(0,n)'
      : 'module.exports=n=>{if(n<0)return 0;return n}'
  }

  /**
   * Select the next tool: the baseline reads the file before its first edit.
   * @param body - Captured prompt and tool transcript.
   * @returns Tool name and serialized arguments.
   */
  function nextTool(body: string) {
    const candidate = body.includes('Prefer Math.max')
    const path = 'clamp.cjs'
    if (!candidate && !body.includes('"role":"tool"'))
      return { name: 'readFile', arguments: JSON.stringify({ path }) }
    const content = solution(candidate)
    return { name: 'writeFile', arguments: JSON.stringify({ path, content }) }
  }

  /**
   * Build an OpenAI-compatible server-sent event.
   * @param data - Delta or terminal usage payload.
   * @returns Event including the two required trailing newlines.
   */
  function event(data: object) {
    const chunk = {
      id: 'fixture',
      object: 'chat.completion.chunk',
      created: 1,
      model: 'fixture',
      ...data,
    }
    return `data: ${JSON.stringify(chunk)}\n\n`
  }

  /**
   * Send one deterministic completion with usage data for replay scoring.
   * @param response - Local HTTP response.
   * @param body - Current chat transcript.
   * @param turn - Ordered request number.
   */
  function emitCompletion(
    response: ServerResponse,
    body: string,
    turn: number,
  ) {
    const { delta, done } = reply(body, turn)
    response.writeHead(200, { 'Content-Type': 'text/event-stream' })
    /** Send one event to the loopback client.
     * @param data - Message payload.
     * @returns Stream backpressure flag.
     */
    const send = (data: object) => response.write(event(data))
    send({ choices: [{ index: 0, delta, finish_reason: null }] })
    send({
      choices: [
        {
          index: 0,
          delta: {},
          finish_reason: done ? 'stop' : 'tool_calls',
        },
      ],
      usage: {
        prompt_tokens: 100,
        completion_tokens: 10,
        total_tokens: 110,
      },
    })
    response.end('data: [DONE]\n\n')
  }
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('registerReplay', () => {
    // Run against the local Docker daemon with node:24 available.
    // The loopback server supplies deterministic completions so the only variable is the guidance.
    it('should replay a PR from Git through Mastra with isolated Docker validation', async (t) => {
      const cwd = mkdtempSync(join(tmpdir(), 'cf-replay-'))
      t.onTestFinished(() => {
        rmSync(cwd, { force: true, recursive: true })
      })
      /**
       * Prepare a temporary PR history.
       * @param args - Git argument vector.
       * @returns Git output.
       * @throws On process failure.
       */
      const git = (...args: string[]) =>
        execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
      /**
       * Materialize a fixture file in the test repository.
       * @param path - Relative filename.
       * @param content - File contents.
       * @throws On write failure.
       */
      const write = (path: string, content: string) => {
        writeFileSync(join(cwd, path), content)
      }
      /**
       * Record the current fixture state in Git.
       * @throws On commit failure.
       */
      const commit = () => {
        git('add', '-A')
        git(
          '-c',
          'user.name=Demo',
          '-c',
          'user.email=demo@example.org',
          '-c',
          'commit.gpgsign=false',
          'commit',
          '-qm',
          'demo',
        )
      }
      git('init', '-q')
      write('clamp.cjs', 'module.exports = n=>n')
      write(
        'check.cjs',
        "const clamp=require('./clamp.cjs'); require('node:assert').deepStrictEqual([-5,0,7].map(clamp),[0,0,7])",
      )
      commit()
      write(
        'clamp.cjs',
        '// hidden historical solution\nmodule.exports = n => n < 0 ? 0 : n',
      )
      commit()
      const head = git('rev-parse', 'HEAD')
      write('AGENTS.md', 'Read before implementation')
      write('llm.txt', 'Prefer Math.max for lower bounds')
      write(
        'replay.json',
        JSON.stringify({
          pr: 'fixture',
          base: 'HEAD~1',
          head: 'HEAD',
          baseline: ['AGENTS.md'],
          candidate: ['llm.txt'],
          tasks: [
            {
              id: 'PROJ-1',
              prompt: 'Clamp negatives to zero',
              files: ['clamp.cjs'],
              context: ['check.cjs'],
              check: { image: 'node:24', argv: ['node', 'check.cjs'] },
            },
          ],
        }),
      )
      const prompts: string[] = []
      const server = createServer((request, response) => {
        let body = ''
        request.setEncoding('utf8')
        request.on('data', (s: string) => {
          body += s
        })
        request.on('end', () => {
          prompts.push(body)
          emitCompletion(response, body, prompts.length)
        })
      })
      await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
      t.onTestFinished(() => {
        server.close()
      })
      const address = server.address()
      assertFixture(address && typeof address !== 'string', 'No mock port')
      const args = [
        resolve('apps/cli/dist/index.js'),
        'replay',
        'replay.json',
        '--provider',
        'fixture',
        '--url',
        'http://127.0.0.1:' + String(address.port) + '/v1',
        '--model',
        'fixture',
        '--allow-docker',
      ]
      const { stdout } = await promisify(execFile)(process.execPath, args, {
        cwd,
        timeout: 75000,
        env: { ...process.env, COMMIT_FIT_KEY: 'fixture' },
      })
      const output = readFileSync(join(cwd, '.commit-fit/replay.json'), 'utf8')
      const task = experimentSchema.parse(JSON.parse(output)).results[0]
      assertFixture(task, 'Missing replay task')
      expect(task.trials).toMatchObject([
        {
          tokens: 330,
          toolCalls: 2,
          acceptance: 1,
          completed: true,
          passed: true,
          changed: true,
          complexity: 2,
          measuredPaths: ['clamp.cjs'],
          writes: [{ slot: 0, changed: true }],
        },
        {
          tokens: 220,
          toolCalls: 1,
          acceptance: 1,
          completed: true,
          passed: true,
          changed: true,
          complexity: 1,
          measuredPaths: ['clamp.cjs'],
          writes: [{ slot: 0, changed: true }],
        },
      ])
      const verified = verifyPairs(task)
      expect(verified.discrepancies).toEqual([])
      expect(verified.summary).toContainEqual(
        expect.objectContaining({
          metric: 'complexity',
          pairs: 1,
          medianSaved: 1,
        }),
      )
      expect(prompts.join('')).not.toContain('hidden historical solution')
      expect(git('rev-parse', 'HEAD')).toBe(head)
      expect(git('diff', '--stat')).toBe('')
      expect(stdout).toContain('medianSaved')
    })
  })
})
