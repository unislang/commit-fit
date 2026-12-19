/** @file Test PR replay through a loopback model endpoint. */

import { test, expect } from 'vitest'
import { execFile, execFileSync } from 'node:child_process'
import { promisify } from 'node:util'
import { createServer } from 'node:http'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { experimentSchema, verifyPairs } from '@commit-fit/domain'

test('replays a PR from Git through Mastra with isolated Docker validation', async (t) => {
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
      const candidate = body.includes('Prefer Math.max')
      const done = body.includes('"saved"') || body.includes('saved')
      const read = !candidate && !body.includes('"role":"tool"')
      const content = candidate
        ? 'module.exports=n=>Math.max(0,n)'
        : 'module.exports=n=>{if(n<0)return 0;return n}'
      const args = JSON.stringify(
        read ? { path: 'clamp.cjs' } : { path: 'clamp.cjs', content },
      )
      const delta = done
        ? { role: 'assistant', content: 'Done' }
        : {
            role: 'assistant',
            tool_calls: [
              {
                index: 0,
                id: 't' + String(prompts.length),
                type: 'function',
                function: {
                  name: read ? 'readFile' : 'writeFile',
                  arguments: args,
                },
              },
            ],
          }
      response.writeHead(200, { 'Content-Type': 'text/event-stream' })
      /**
       * Write a simulated model event.
       * @param data - Event payload.
       * @returns Stream write result.
       */
      const send = (data: object) =>
        response.write(
          'data: ' +
            JSON.stringify({
              id: 'fixture',
              object: 'chat.completion.chunk',
              created: 1,
              model: 'fixture',
              ...data,
            }) +
            '\n\n',
        )
      send({ choices: [{ index: 0, delta, finish_reason: null }] })
      send({
        choices: [
          { index: 0, delta: {}, finish_reason: done ? 'stop' : 'tool_calls' },
        ],
        usage: { prompt_tokens: 100, completion_tokens: 10, total_tokens: 110 },
      })
      response.end('data: [DONE]\n\n')
    })
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  t.onTestFinished(() => {
    server.close()
  })
  const address = server.address()
  if (!address || typeof address === 'string') throw Error('No mock port')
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
  if (!task) throw Error('Missing replay task')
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
    expect.objectContaining({ metric: 'complexity', pairs: 1, medianSaved: 1 }),
  )
  expect(prompts.join('')).not.toContain('hidden historical solution')
  expect(git('rev-parse', 'HEAD')).toBe(head)
  expect(git('diff', '--stat')).toBe('')
  expect(stdout).toContain('medianSaved')
})
