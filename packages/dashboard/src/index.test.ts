/** @file Test safe report embedding. */

import { test, expect } from 'vitest'
import { dashboard } from './index.js'
test('report strings cannot close the surrounding script or trigger replacement', () => {
  const html = dashboard({
    repo: '</script>$&',
    head: 'a',
    generated: 'now',
    provider: 'offline',
    commits: [],
    profiles: [],
  })
  expect(html).toContain('\\u003c/script>$&')
  expect(html).not.toContain('__REPORT_JSON__')
})
