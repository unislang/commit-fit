/** @file Test domain exports. */

import { test, expect } from 'vitest'
import * as api from './index.js'
test('exposes the domain workspace API', () => {
  for (const name of [
    'reportSchema',
    'reviewSchema',
    'matchesSearch',
    'bucket',
  ])
    expect(api).toHaveProperty(name)
})
