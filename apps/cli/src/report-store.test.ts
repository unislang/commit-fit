/** @file Test report persistence and alert projection. */

import { test, expect } from 'vitest'
import { alerts, load, save, saveBundle } from './report-store.js'
import {
  mkdtempSync,
  rmSync,
  readdirSync,
  renameSync,
  readFileSync,
  mkdirSync,
} from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
test('stages all artifacts and rolls back both newly created and replaced files', (t) => {
  const out = mkdtempSync(join(tmpdir(), 'cf-bundle-'))
  t.onTestFinished(() => {
    rmSync(out, { recursive: true, force: true })
  })
  saveBundle(out, { 'index.html': 'previous' })
  const files = {
    'index.html': 'current',
    'alerts.json': '[]',
    'findings.csv': 'commit,rule',
    'manifest.json': '{}',
  }
  expect(() => {
    saveBundle(out, files, (source, destination) => {
      if (String(destination).endsWith('manifest.json'))
        throw Error('disk error')
      renameSync(source, destination)
    })
  }).toThrow('disk error')
  expect(readdirSync(out)).toEqual(['index.html'])
  expect(readFileSync(join(out, 'index.html'), 'utf8')).toBe('previous')
  expect(() => {
    saveBundle(out, { '../escape.json': 'oops' })
  }).toThrow('filename')
  expect(() => {
    saveBundle(out, { '../escape.csv': 'no' })
  }).toThrow('filename')
  mkdirSync(join(out, 'manifest.json'))
  expect(() => {
    saveBundle(out, files)
  }).toThrow('regular')
  expect(readFileSync(join(out, 'index.html'), 'utf8')).toBe('previous')
})
test('retains the prior copy if the filesystem also prevents recovery', (t) => {
  const out = mkdtempSync(join(tmpdir(), 'cf-recovery-'))
  t.onTestFinished(() => {
    rmSync(out, { recursive: true, force: true })
  })
  saveBundle(out, { 'index.html': 'original' })
  const index = join(out, 'index.html')
  expect(() => {
    saveBundle(
      out,
      { 'index.html': 'new', 'alerts.json': '[]' },
      (source, destination) => {
        if (destination === index) {
          renameSync(source, destination)
          return
        }
        rmSync(index)
        mkdirSync(index)
        throw Error('simulated interruption')
      },
    )
  }).toThrow('recovery files')
  const stage = readdirSync(out).find((path) =>
    path.startsWith('.commit-fit-stage-'),
  )
  expect(
    readFileSync(join(out, String(stage), 'previous-index.html'), 'utf8'),
  ).toBe('original')
})
test('invalid report data is rejected without retaining temp files', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'cf-'))
  t.onTestFinished(() => {
    rmSync(dir, { recursive: true, force: true })
  })
  save(dir, 'knowledge.json', '{}')
  expect(() => load(dir)).toThrow()
  expect(readdirSync(dir)).toEqual(['knowledge.json'])
  expect(alerts([])).toEqual([])
})
