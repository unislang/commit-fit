/** @file Test query filters and display formats. */

import {
  afterAll,
  describe,
  beforeEach,
  afterEach,
  it,
  vi,
  expect,
} from 'vitest'
import { Command } from 'commander'

describe('query.ts', async () => {
  vi.doMock('../report-store.js', () => ({
    /**
     * Provide a commit without alerts.
     * @returns Unflagged report fixture.
     */
    load: () => ({ commits: [{ findings: [] }] }),
  }))

  const { registerQuery } = await import('./query.js')

  afterAll(() => {
    vi.doUnmock('../report-store.js')
    vi.resetModules()
  })

  const flagged = {
    commits: [
      {
        id: 'def',
        parents: [],
        files: [],
        date: '2026-01-02',
        name: 'Sam',
        title: 'docs(x): help',
        findings: [{ rule: 'Help' }],
      },
      {
        id: 'abc',
        parents: ['def'],
        files: [
          {
            path: 'a.ts',
            complexity: {
              delta: -5,
              functions: [{ name: 'parse', before: 15, after: 10, delta: -5 }],
            },
          },
        ],
        complexity: { before: 1, after: 2, delta: 1 },
        date: '2026-01-01',
        name: 'Alex',
        title: 'feat(x): new',
        tags: ['Node manifest'],
        findings: [{ rule: 'Check' }, { rule: 'Help' }, { rule: 'Check' }],
      },
    ],
  }
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('registerQuery', () => {
    it('should filter an empty JSON result by alerts', async () => {
      const log = vi.spyOn(console, 'log').mockImplementation(() => {})
      const cli = new Command()
      registerQuery(cli)
      await cli.parseAsync(['query', '--alerts', '--json'], { from: 'user' })
      expect(log).toHaveBeenCalledExactlyOnceWith('[]')
    })
    it('should include finding counts and tags in formatted queries', async () => {
      vi.resetModules()
      vi.doMock('../report-store.js', () => ({
        /**
         * Provide a named rule for display assertions.
         * @returns Flagged report fixture.
         */
        load: () => flagged,
      }))
      const { registerQuery: register } = await import('./query.js')
      const cli = new Command()
      register(cli)
      const log = vi.spyOn(console, 'log').mockImplementation(() => {})
      await cli.parseAsync(['query', '--alerts'], { from: 'user' })
      expect(log).toHaveBeenCalledTimes(2)
      expect(log).toHaveBeenCalledWith(
        expect.stringContaining('Check ×2, Help'),
      )
      log.mockClear()
      await cli.parseAsync(['query', '--tag', 'Node manifest', '--json'], {
        from: 'user',
      })
      expect(JSON.parse(String(log.mock.lastCall?.[0]))).toMatchObject([
        {
          id: 'abc',
          findings: [{ rule: 'Check' }, { rule: 'Help' }, { rule: 'Check' }],
        },
      ])
      log.mockClear()
      await cli.parseAsync(['query', '--tag', 'Node manifest'], {
        from: 'user',
      })
      expect(log).toHaveBeenCalledTimes(1)
      expect(log).toHaveBeenCalledExactlyOnceWith(
        expect.stringContaining('[Node manifest]'),
      )
      const ranked = new Command()
      register(ranked)
      log.mockClear()
      await ranked.parseAsync(['query', '--priorities'], { from: 'user' })
      expect(log).toHaveBeenCalledTimes(6)
      expect(log).toHaveBeenCalledWith(expect.stringContaining('15 → 10'))
      expect(log).toHaveBeenCalledWith(expect.stringContaining('Occurrences'))
      log.mockClear()
      await ranked.parseAsync(['query', '--priorities', '--json'], {
        from: 'user',
      })
      expect(log).toHaveBeenCalledExactlyOnceWith(
        expect.stringContaining('"improved"'),
      )
    })
    it('should export comparable contributor rates and keep a filtered singleton unranked', async () => {
      vi.resetModules()
      const checks = [{ path: 'checks', role: 'test', added: 1 }]
      const authors = [
        { author: 'a', name: '', role: 'source', extra: checks },
        { author: 'b', name: 'b', role: 'source', extra: [] },
        { author: 'c', name: 'c', role: 'docs', extra: [] },
      ]
      const commits = authors.flatMap(({ author, name, role, extra }) =>
        Array.from({ length: 5 }, (_, i) => ({
          id: author + String(i),
          author,
          name,
          parents: ['parent'],
          date: '2025-01-01',
          title: 'feat',
          subject: 'change',
          type: 'feat',
          scope: '',
          feature: '',
          summary: '',
          findings: [],
          tags: [author],
          files: [{ path: 'code', role, added: 1 }, ...extra],
        })),
      )
      vi.doMock('../report-store.js', () => ({
        /** Supply unfiltered rows for author attribution.
         * @returns Three groups and an empty corrective-link index.
         */
        load: () => ({ commits, profiles: [] }),
      }))
      const { registerQuery: register } = await import('./query.js')
      const log = vi.spyOn(console, 'log').mockImplementation(() => {})
      for (const extra of [[], ['--tag', 'a', '--json']]) {
        const cli = new Command()
        register(cli)
        await cli.parseAsync(['query', '--contributors', 'tests', ...extra], {
          from: 'user',
        })
      }
      expect(log).toHaveBeenCalledTimes(5)
      expect(log).toHaveBeenCalledWith(expect.stringContaining('#1 · a · 5/5'))
      expect(log).toHaveBeenCalledWith(
        expect.stringContaining('Unranked · c · No observations'),
      )
      expect(log).toHaveBeenCalledWith(
        expect.stringContaining('"ranked": false'),
      )
    })
  })
})
