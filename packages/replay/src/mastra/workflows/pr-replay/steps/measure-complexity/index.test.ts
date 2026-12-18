/** @file Test measure-complexity public exports. */

import { expect, test } from 'vitest'
import * as api from './index.js'
test('exposes measure-complexity contracts and factory', () => {
  expect(Object.keys(api).sort()).toEqual(
    [
      'measureComplexityInputsSchema',
      'measureComplexityOutputsSchema',
      'createMeasureComplexityStep',
    ].sort(),
  )
})
