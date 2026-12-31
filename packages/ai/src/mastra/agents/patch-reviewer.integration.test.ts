/** @file Test Mastra patch review against compatible endpoints. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { reviewer } from '@commit-fit/ai'

describe('patch-reviewer.ts', () => {
  const answer = {
    type: 'fix',
    description: 'guard null',
    feature: 'Parsing',
    summary: 'Checks input.',
    findings: [],
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('reviewer', () => {
    it('should review through both compatible transports', async (t) => {
      const requests: [string | undefined, string][] = []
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
              usage: {
                prompt_tokens: 10,
                completion_tokens: 10,
                total_tokens: 20,
              },
            }),
          )
        })
      })
      server.listen(0, '127.0.0.1')
      await once(server, 'listening')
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
      await expect(
        review({ subject: 'repair', diff: 'guard()' }),
      ).rejects.toThrow()
    })
  })
})
