/** @file Test offline demonstration generation. */

import { test, expect, vi } from 'vitest'
const write = vi.hoisted(() => vi.fn())
vi.mock('node:fs', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  writeFileSync: write,
}))
test('generates a synthetic report with both range charts', async () => {
  const { required } = await import('./generate-demo.js')
  expect(write).toHaveBeenCalledWith(
    'examples/demo.html',
    expect.stringContaining('Files changed per commit'),
  )
  expect(write).toHaveBeenCalledWith(
    'examples/demo.html',
    expect.stringContaining('Lines changed per commit'),
  )
  expect(write).toHaveBeenCalledWith(
    'examples/demo.html',
    expect.not.stringMatching(/[ \t]+$|\r/m),
  )
  expect(() => {
    required(undefined)
  }).toThrow('Invalid sample')
})
