/** @file Test verify-implementation public exports. */

import { expect, test } from 'vitest'
import * as api from './index.js'
test('exposes verify-implementation contracts and factory', () => {
  expect(Object.keys(api).sort()).toEqual(
    [
      'verifyImplementationInputsSchema',
      'verifyImplementationOutputsSchema',
      'createVerifyImplementationStep',
    ].sort(),
  )
})
