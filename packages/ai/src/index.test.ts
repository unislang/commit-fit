/** @file Test the AI package entry point. */

import { test, expect } from 'vitest'
import * as api from './index.js'
test('exposes the ai workspace API', () => {
  for (const name of ['reviewer']) expect(api).toHaveProperty(name)
})
