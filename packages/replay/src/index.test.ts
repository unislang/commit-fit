/** @file Test replay package exports. */

import { expect, test } from 'vitest'
import { replay } from './index.js'
import { replay as runExperiment } from './replay.js'

test('exports the experiment runner', () => {
  expect(replay).toBe(runExperiment)
})
