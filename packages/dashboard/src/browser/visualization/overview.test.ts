/** @file Verify comparison labels independently of chart layout. */
import { test, expect } from 'vitest'
import { signed } from './overview.js'
test('distinguishes increases, decreases, and zero', () => {
  expect([1, -1, 0].map(signed)).toEqual(['+1', '-1', '0'])
})
