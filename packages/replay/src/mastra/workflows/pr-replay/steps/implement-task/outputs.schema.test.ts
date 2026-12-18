/** @file Test implement-task result validation. */

import { expect, test } from 'vitest'
import { implementTaskOutputsSchema } from './outputs.schema.js'

test('implementation output preserves unknown usage and nullable deletions', () => {
  const result = {
    variant: 'candidate',
    changed: true,
    completed: true,
    tools: { writeFile: 1 },
    failures: [],
    modelCalls: 2,
    toolCalls: 1,
    elapsedMs: 42,
    inputTokens: 0,
    outputTokens: 0,
    tokens: null,
    edits: [{ path: 'removed', content: null }],
  }
  expect(implementTaskOutputsSchema.parse(result)).toEqual(result)
  for (const invalid of [
    { tools: { writeFile: -1 } },
    { tokens: 1.5 },
    { edits: [{ path: 'x' }] },
  ])
    expect(
      implementTaskOutputsSchema.safeParse({ ...result, ...invalid }).success,
    ).toBe(false)
})
