/** @file Test in-memory trial tools and edit permissions. */

import { expect, test } from 'vitest'
import { trialFiles } from './trial-files.js'

test('tools restrict all changes to editable files in a trial', async () => {
  const files = new Map([['check.ts', 'validation']])
  const { readFile, writeFile } = trialFiles(files, ['app.ts'])
  expect(await readFile.execute?.({ path: 'check.ts' })).toEqual({
    content: 'validation',
  })
  expect(
    await writeFile.execute?.({ path: 'check.ts', content: null }),
  ).toEqual({ saved: false })
  expect(await writeFile.execute?.({ path: 'app.ts', content: '' })).toEqual({
    saved: true,
  })
  expect(await readFile.execute?.({ path: 'app.ts' })).toEqual({ content: '' })
  expect(await writeFile.execute?.({ path: 'app.ts', content: null })).toEqual({
    saved: true,
  })
  expect(await readFile.execute?.({ path: 'app.ts' })).toEqual({
    content: null,
  })
  expect([...files]).toEqual([['check.ts', 'validation']])
})
test('ordered write evidence excludes paths, file contents and refused operations', async () => {
  const writes: { slot: number; changed: boolean }[] = []
  const { writeFile } = trialFiles(new Map(), ['a', 'private'], writes)
  for (const [path, content] of [
    ['private', 'secret'],
    ['private', 'secret'],
    ['denied', 'deny'],
    ['a', null],
    ['private', null],
  ] as const)
    await writeFile.execute?.({ path, content })
  expect(writes).toEqual([
    { slot: 1, changed: true },
    { slot: 1, changed: false },
    { slot: 0, changed: false },
    { slot: 1, changed: true },
  ])
})
