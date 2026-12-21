/** @file Test report persistence and alert projection. */

import {
  afterAll,
  describe,
  beforeEach,
  afterEach,
  it,
  vi,
  expect,
} from 'vitest'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { ok as assertFixture } from 'node:assert/strict'

describe('report-store.ts', async () => {
  vi.doMock('node:fs', async () => {
    const { fs } = await import('memfs')
    return { ...fs, renameSync: vi.fn(fs.renameSync) }
  })

  const { alerts, load, save, saveBundle } = await import('./report-store.js')

  const {
    mkdtempSync,
    rmSync,
    readdirSync,
    renameSync,
    readFileSync,
    mkdirSync,
  } = await import('node:fs')

  afterAll(() => {
    vi.doUnmock('node:fs')
    vi.resetModules()
  })

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('saveBundle', () => {
    it('should stage all artifacts and rolls back both newly created and replaced files', (t) => {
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
          assertFixture(
            !String(destination).endsWith('manifest.json'),
            'disk error',
          )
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
    it('should retain the prior copy if the filesystem also prevents recovery', (t) => {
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
            vi.mocked(renameSync).mockImplementationOnce(() => {
              throw Error('rollback blocked')
            })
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
  })

  describe('load', () => {
    it('should reject invalid data without retaining temporary files', (t) => {
      const dir = mkdtempSync(join(tmpdir(), 'cf-'))
      t.onTestFinished(() => {
        rmSync(dir, { recursive: true, force: true })
      })
      save(dir, 'knowledge.json', '{}')
      expect(() => load(dir)).toThrow()
      expect(readdirSync(dir)).toEqual(['knowledge.json'])
      expect(alerts([])).toEqual([])
    })
  })
})
