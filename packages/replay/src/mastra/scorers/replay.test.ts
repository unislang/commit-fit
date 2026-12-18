/** @file Test acceptance and reference scoring. */

import { expect, test } from 'vitest'
import { acceptanceScorer, referenceScorer } from './replay.js'

test('scores both acceptance and partial reference agreement', async () => {
  expect(
    (
      await acceptanceScorer.run({
        input: 'task',
        output: { completed: true, changed: true, passed: false },
      })
    ).score,
  ).toBe(0)
  expect(
    (await referenceScorer.run({ input: 'task', output: [true, false] })).score,
  ).toBe(0.5)

  expect(
    (
      await acceptanceScorer.run({
        input: 'task',
        output: { completed: false, changed: true, passed: true },
      })
    ).score,
  ).toBe(0)
  expect(
    (
      await acceptanceScorer.run({
        input: 'task',
        output: { completed: true, changed: false, passed: true },
      })
    ).score,
  ).toBe(0)
  expect(
    (
      await acceptanceScorer.run({
        input: 'task',
        output: { completed: true, changed: true, passed: true },
      })
    ).score,
  ).toBe(1)
})
