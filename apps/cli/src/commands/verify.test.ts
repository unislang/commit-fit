/** @file Test report verification against a faked Git history. */

import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import { Command } from 'commander'
import { analyze } from '@commit-fit/analysis'
import { defaults } from '@commit-fit/domain'

describe('verify.ts', async () => {
  const record = '\x1e'
  const field = '\x1f'
  const execFileSync = vi.fn()
  const commit = analyze({
    ...{ id: 'c1', parents: [], name: 'A', email: 'a@example.com' },
    ...{ date: '2026-01-02T00:00:00+00:00', subject: 'feat: add' },
    message: '',
    diff: '',
    files: [{ path: 'src/a.ts', added: 3, deleted: 1, binary: false }],
  })
  const report: {
    head: string
    commits: (typeof commit)[]
    activity?: { limited: boolean }
  } = { head: 'h1', commits: [commit] }
  const load = vi.fn(() => report)

  vi.doMock('node:child_process', () => ({ execFileSync }))
  vi.doMock('../report-store.js', () => ({ load }))
  vi.doMock('../options.js', () => ({
    /**
     * Resolve fixed command paths.
     * @returns Repository, output folder and default settings.
     */
    paths: () => ({ repo: 'repo', out: 'out', settings: defaults }),
  }))

  const { registerVerify, runVerify } = await import('./verify.js')
  const { logArgs } = await import('../reconcile.js')

  /**
   * Format one commit as `git log` prints it for reconciliation.
   * @param id - Commit ID.
   * @param rows - Numstat rows.
   * @returns Log text.
   */
  function logOf(id: string, ...rows: string[]) {
    const header = [id, 'a@example.com', 'A', '2026-01'].join(field)
    return record + header + '\n\n' + rows.join('\n') + '\n'
  }

  beforeEach(vi.clearAllMocks)
  afterEach(() => {
    vi.restoreAllMocks()
    process.exitCode = undefined
  })
  afterAll(() => {
    vi.doUnmock('node:child_process')
    vi.doUnmock('../report-store.js')
    vi.doUnmock('../options.js')
    vi.resetModules()
  })

  describe('runVerify', () => {
    it('should report a match and read Git at the scanned head', () => {
      const log = vi.spyOn(console, 'log').mockImplementation(() => {})
      const git = vi.fn(() => logOf('c1', '3\t1\tsrc/a.ts'))
      expect(runVerify(new Command(), git)).toEqual([])
      expect(git).toHaveBeenCalledExactlyOnceWith('repo', logArgs('h1'))
      expect(log).toHaveBeenCalledExactlyOnceWith(
        'Report matches Git · 1 commits · 1 authors · 1 files · +3 · −1',
      )
      expect(process.exitCode).toBeUndefined()
    })

    it('should list differences and set exit status 2', () => {
      const log = vi.spyOn(console, 'log').mockImplementation(() => {})
      const git = vi.fn(() => logOf('c1', '4\t1\tsrc/a.ts'))
      const expected = [
        'added: Git 4, report 3',
        'monthLines 2026-01: Git 5, report 4',
        'folderLines src: Git 5, report 4',
      ]
      expect(runVerify(new Command(), git)).toEqual(expected)
      expect(log.mock.calls).toEqual(expected.map((line) => [line]))
      expect(process.exitCode).toBe(2)
    })

    it('should compare only scanned commits and skip shallow diffs', () => {
      vi.spyOn(console, 'log').mockImplementation(() => {})
      const shallow = {
        ...commit,
        id: 'c0',
        diffUnavailable: 'shallow' as const,
        files: [],
        added: 0,
        deleted: 0,
      }
      load.mockReturnValueOnce({
        ...report,
        commits: [shallow, commit],
        activity: { limited: true },
      })
      const git = vi.fn(
        () =>
          logOf('old') +
          logOf('c0', '9\t0\tsrc/b.ts') +
          logOf('c1', '3\t1\tsrc/a.ts'),
      )
      expect(runVerify(new Command(), git)).toEqual([])
    })
  })

  describe('registerVerify', () => {
    it('should run Git in the repository from the command line', async () => {
      vi.spyOn(console, 'log').mockImplementation(() => {})
      execFileSync.mockReturnValue(logOf('c1', '3\t1\tsrc/a.ts'))
      const cli = new Command()
      registerVerify(cli)
      await cli.parseAsync(['verify'], { from: 'user' })
      expect(execFileSync).toHaveBeenCalledExactlyOnceWith(
        'git',
        logArgs('h1'),
        expect.objectContaining({ cwd: 'repo', maxBuffer: 1 << 30 }),
      )
    })
  })
})
