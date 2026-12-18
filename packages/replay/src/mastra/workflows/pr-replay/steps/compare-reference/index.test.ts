/** @file Test compare-reference public exports. */

import { expect, test } from 'vitest'
import * as api from './index.js'
test('exposes compare-reference contracts and factory', () => {
  expect(Object.keys(api).sort()).toEqual(
    [
      'compareReferenceInputsSchema',
      'compareReferenceOutputsSchema',
      'createCompareReferenceStep',
    ].sort(),
  )
})
