/** @file Test Git package exports. */

import { test, expect } from 'vitest'
import * as api from './index.js'
test('exposes the git workspace API', () => {
  for (const name of ['repository', 'planRewrite', 'validateTitle'])
    expect(api).toHaveProperty(name)
})
