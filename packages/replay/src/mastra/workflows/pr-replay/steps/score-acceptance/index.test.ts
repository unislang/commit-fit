/** @file Test score-acceptance public exports. */

import { expect, test } from 'vitest'
import * as api from './index.js'
test('exposes score-acceptance contracts and factory', () => {
  expect(Object.keys(api).sort()).toEqual(
    [
      'scoreAcceptanceInputsSchema',
      'scoreAcceptanceOutputsSchema',
      'createScoreAcceptanceStep',
    ].sort(),
  )
})
