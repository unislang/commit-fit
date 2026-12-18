/** @file Test Mastra patch review against compatible endpoints. */

import { test, expect, vi } from 'vitest'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { reviewer } from '@commit-fit/ai'
test('Mastra and AI SDK review through both compatible transports', async (t) => {
  const requests: [string | undefined, string][] = []
  const answer = {
    type: 'fix',
    description: 'guard null',
    feature: 'Parsing',
    summary: 'Checks input.',
    findings: [],
  }
  let responseContent = JSON.stringify(answer)
  const server = createServer((req, res) => {
    let body = ''
    req.setEncoding('utf8')
    req.on('data', (chunk: string) => {
      body += chunk
    })
    req.on('end', () => {
      requests.push([req.url, body])
      res.setHeader('Content-Type', 'application/json')
      res.end(
        JSON.stringify({
          id: 'mock',
          object: 'chat.completion',
          created: 1,
          model: 'local',
          choices: [
            {
              index: 0,
              message: { role: 'assistant', content: responseContent },
              finish_reason: 'stop',
            },
          ],
          usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 },
        }),
      )
    })
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  t.onTestFinished(() => {
    server.close()
  })
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  for (const provider of ['lmstudio', 'ollama', 'custom-server'] as const) {
    const review = reviewer({
      provider,
      model: 'local',
      temperature: 0.35,
      maxDiffChars: 10,
      url: 'http://127.0.0.1:' + String(address.port) + '/v1',
    })
    assert.deepEqual(
      await review({ subject: 'repair', diff: '+ guard() PRIVATE' }),
      answer,
    )
    const request = requests.at(-1)
    assert.ok(request)
    const [url, body] = request
    assert.equal(url, '/v1/chat/completions')
    assert.ok(!body.includes('PRIVATE'))
    assert.ok(body.includes('0.35'))
    assert.match(body, /guard\(\)/)
    assert.ok(body.includes('findings'))
    assert.ok(!body.includes('response_format'))
  }
  const review = reviewer({
    provider: 'ollama',
    model: 'local',
    url: 'http://127.0.0.1:' + String(address.port) + '/v1',
  })
  responseContent = JSON.stringify({ ...answer, type: 'unsupported' })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  await expect(review({ subject: 'repair', diff: 'guard()' })).rejects.toThrow()
})
test('rejects missing models and non-loopback servers', () => {
  for (const provider of ['lmstudio', 'ollama'] as const) {
    assert.throws(() => reviewer({ provider }), /model/)
    assert.equal(typeof reviewer({ provider, model: 'local' }), 'function')
    for (const url of ['https://example.org', 'ftp://localhost'])
      assert.throws(() => reviewer({ provider, model: 'x', url }), /loopback/)
  }
})
test('surfaces provider errors without leaking generated text', async () => {
  vi.stubEnv('COMMIT_FIT_KEY', 'test-key')
  vi.resetModules()
  vi.doMock('@mastra/core/agent', () => ({
    Agent: class {
      /**
       * Simulate a Mastra generation failure.
       * @returns Rejected review outcome.
       */
      generate() {
        return Promise.resolve({ error: new Error('provider down') })
      }
    },
  }))
  const { reviewer: create } = await import('./patch-reviewer.js')
  const call = create({ provider: 'lmstudio', model: 'local' })
  await expect(call({ subject: 'a', diff: 'b' })).rejects.toThrow(
    'Model review failed',
  )
  vi.unstubAllEnvs()
})
