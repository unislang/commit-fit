/** @file Test global option resolution. */

import { test, expect } from 'vitest'
import { Command } from 'commander'
import { paths } from './options.js'
test('paths preserve spaces', () => {
  const cli = new Command()
    .option('--repo <path>')
    .option('--out <path>')
    .parse(['--repo', 'a repo', '--out', 'an output'], { from: 'user' })
  expect(paths(cli)).toMatchObject({ repo: 'a repo', out: 'an output' })
})
import { vi } from 'vitest'
test('output falls back to environment then settings', (t) => {
  t.onTestFinished(() => {
    vi.unstubAllEnvs()
  })
  vi.stubEnv('COMMIT_FIT_OUT', undefined)
  expect(paths(new Command()).out).toBe('.commit-fit')
  vi.stubEnv('COMMIT_FIT_OUT', './reports')
  expect(paths(new Command()).out).toBe('./reports')
})
