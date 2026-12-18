/** @file Test analysis exports. */

import { test, expect } from 'vitest'
import * as api from './index.js'
test('exposes the analysis workspace API', () => {
  for (const name of ['analyze', 'compile', 'clean'])
    expect(api).toHaveProperty(name)
})
