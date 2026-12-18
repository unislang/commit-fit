/** @file Verify checkpoint isolation, invalidation and independent model result lifetimes. */

import { DatabaseSync } from 'node:sqlite'
import { expect, test, vi } from 'vitest'
import { cacheSchema, type Patch } from '@commit-fit/domain'
import { analyze } from '@commit-fit/analysis'
import { results } from './results.js'

const patch: Patch = {
  id: 'sha',
  parents: [],
  date: '2025-01-01',
  name: 'A',
  email: 'a@example.org',
  subject: 'Fix input',
  message: 'private full message',
  diff: 'private diff',
  files: [],
}
const generation = {
  type: 'fix' as const,
  description: 'guard input',
  feature: 'parser',
  summary: 'Handles missing input',
  findings: [],
}
const profile = { provider: 'ollama', model: 'fixture' }
const config = cacheSchema.parse({ directory: 'unused', reviews: true })
test('validates every restore and drops invalid, expired and cross-policy records', async (t) => {
  const db = new DatabaseSync(':memory:')
  t.onTestFinished(() => {
    db.close()
  })
  const generate = vi.fn(() => Promise.resolve(generation))
  const cache = results(db, config, 'repo', profile, 'policy')
  const commit = analyze(patch)
  expect(cache.load('sha')).toBeUndefined()
  cache.save(commit)
  expect(cache.load('sha')).toEqual(commit)
  expect(
    results(db, config, 'other', profile, 'policy').load('sha'),
  ).toBeUndefined()
  await cache.review(patch, generate)
  const updated = results(db, config, 'repo', profile, 'new policy')
  expect(updated.load('sha')).toBeUndefined()
  expect(await updated.review(patch, generate)).toEqual(generation)
  expect(generate).toHaveBeenCalledOnce()
  expect(
    JSON.stringify(db.prepare('SELECT * FROM results').all()),
  ).not.toContain('private')
  await cache.review({ ...patch, diff: 'changed' }, generate)
  await cache.review({ ...patch, subject: 'changed' }, generate)
  await results(
    db,
    config,
    'repo',
    { ...profile, model: 'new' },
    'policy',
  ).review(patch, generate)
  await results(
    db,
    { ...config, revision: 'v2' },
    'repo',
    profile,
    'policy',
  ).review(patch, generate)
  expect(generate).toHaveBeenCalledTimes(5)
  db.exec("UPDATE results SET body='broken'")
  expect(cache.load('sha')).toBeUndefined()
  await cache.review(patch, generate)
  expect(generate).toHaveBeenCalledTimes(6)
  db.exec('UPDATE results SET expires=0')
  expect(
    results(db, config, 'repo', profile, 'policy').load('sha'),
  ).toBeUndefined()
  expect(db.prepare('SELECT * FROM results').all()).toHaveLength(0)
})
test('failed reviews and disabled storage leave no reusable model results', async (t) => {
  const db = new DatabaseSync(':memory:')
  t.onTestFinished(() => {
    db.close()
  })
  const generate = vi
    .fn()
    .mockRejectedValueOnce(Error('generation failed'))
    .mockResolvedValueOnce({})
    .mockResolvedValue(generation)
  const cache = results(db, config, 'repo', profile, 'policy')
  await expect(cache.review(patch, generate)).rejects.toThrow(
    'generation failed',
  )
  await expect(cache.review(patch, generate)).rejects.toThrow()
  const disabled = results(
    db,
    { ...config, reviews: false },
    'repo',
    profile,
    'policy',
  )
  disabled.save(analyze(patch))
  expect(disabled.load('sha')).toBeUndefined()
  await disabled.review(patch, generate)
  await disabled.review(patch, generate)
  expect(db.prepare('SELECT * FROM results').all()).toHaveLength(0)
  expect(generate).toHaveBeenCalledTimes(4)
})
