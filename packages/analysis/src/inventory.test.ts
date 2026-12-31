/** @file Test historical project discovery and cache isolation. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { inventory } from './inventory.js'
import { defaults } from '@commit-fit/domain'
import { analyze } from './analyze-commit.js'

describe('inventory.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('inventory', () => {
    it('should track multiple ecosystems, inheritance, migrations, limits, deletions and branch isolation', () => {
      const paths = [
        'pnpm-lock.yaml',
        'web/package.json',
        'web/tsconfig.json',
        'web/pom.xml',
        'api/build.gradle',
        'tools/setup.py',
        'bad/package.json',
        'a\nb/package.json',
        'Dockerfile',
        'lib/package.json',
      ]
      const reader = {
        tree: vi.fn((id: string) =>
          (id === 'removed' ? [] : paths).map((path) => ({
            path,
            bytes: path.startsWith('bad') ? 1e8 : 50,
          })),
        ),
        /**
         * Return declarations for a requested fixture revision.
         * @param options - Revision selector.
         * @param keys - Requested manifests.
         * @returns Manifest contents keyed by path.
         */
        sources: ({ id }: { id: string }, keys: string[]) =>
          new Map(
            keys.map((path) => [
              path,
              {
                after:
                  path === 'web/package.json' && id === 'next'
                    ? '{"packageManager":"npm@10"}'
                    : '{"dependencies":{"demo":"1"}}',
              },
            ]),
          ),
      }
      const run = inventory(reader, defaults.analysis.discovery)
      /**
       * Analyze and enrich a synthetic project change.
       * @param id - Revision ID.
       * @param parents - Parent IDs.
       * @param files - Changed paths.
       * @returns Enriched scan fixture.
       */
      function scan(id: string, parents: string[], files: string[]) {
        const c = analyze({
          name: 'user',
          email: '',
          id,
          parents,
          date: '',
          subject: '',
          message: '',
          diff: '',
          files: files.map((path) => ({
            path,
            added: 1,
            deleted: 0,
            binary: false,
          })),
        })
        Object.freeze(c)
        for (const file of c.files) Object.freeze(file)
        const enriched = run(
          c,
          'fix\n\nTask: DEV-21\nSecret: hidden\nCo-authored-by: Other <other@example.test>',
        )
        return { c: enriched.commit, snapshot: enriched.projects() }
      }
      const { c, snapshot } = scan(
        'first',
        [],
        [
          'web/package.json',
          'api/Service.kt',
          'tools/a.py',
          'web/src/Button.tsx',
          'LICENSE',
          'web/tsconfig.json',
        ],
      )
      expect(c.files.map((f) => f.language)).toEqual([
        undefined,
        'Kotlin',
        'Python',
        'TypeScript',
        undefined,
        undefined,
      ])
      expect(c.coauthored).toBe(true)
      expect(c.trailers).toEqual(['Task: DEV-21'])
      expect(c.tags).toContain('Cross-project')
      expect(c.managers).toEqual(['Gradle', 'Maven', 'pnpm'])
      expect(c.libraries).toEqual(['demo'])
      expect(c.tools).toEqual(['TypeScript'])
      expect(
        snapshot.filter((p) => p.root === 'bad').map((p) => p.unparsed),
      ).toEqual([['bad/package.json']])
      snapshot
        .filter((p) => p.root === 'web')
        .forEach((p) => {
          p.managers.push('leak')
        })
      expect(scan('next', ['first'], ['web/package.json']).c.managers).toEqual([
        'Maven',
        'npm',
      ])
      expect(scan('other', ['first'], ['web/src/app.ts']).c.managers).toEqual([
        'Maven',
        'pnpm',
      ])
      expect(reader.tree).toHaveBeenCalledTimes(2)
      expect(reader.tree).toHaveBeenNthCalledWith(1, 'first')
      expect(reader.tree).toHaveBeenNthCalledWith(2, 'next')
      expect(
        scan('removed', ['first'], ['web/package.json']).c.files.map(
          (file) => file.project,
        ),
      ).toEqual(['web'])
      expect(run.restore('removed')).toEqual([])
      for (let i = 0; i < 66; i++) run.restore(String(i))
    })
    it('should report unavailable manifest blobs and refuse a non-advancing batch', () => {
      const policy = defaults.analysis.discovery
      const reader = {
        /**
         * List an intentionally unavailable manifest.
         * @returns Synthetic tree entry.
         */
        tree: () => [{ path: 'package.json', bytes: 5 }],
        /**
         * Simulate a missing blob.
         * @returns Empty source map.
         */
        sources: () => new Map<string, { after: string }>(),
      }
      expect(() => inventory(reader, { ...policy, batchFiles: 0 })).toThrow(
        RangeError,
      )
      const c = analyze({
        name: 'a',
        email: 'a',
        id: 'id',
        date: '',
        subject: '',
        message: '',
        parents: [],
        files: [],
        diff: '',
      })
      expect(inventory(reader, policy)(c, '').projects()[0]?.unparsed).toEqual([
        'package.json',
      ])
    })
    it.each([
      [new Set(['parent']), 'parent'],
      [new Set<string>(), 'child'],
      [undefined, 'child'],
    ])(
      'should inspect an uncached first parent only when %o selects it',
      (selected, inspected) => {
        const reader = {
          tree: vi.fn(() => [{ path: 'web/package.json', bytes: 5 }]),
          sources: vi.fn(() => new Map<string, { after: string }>()),
        }
        const c = analyze({
          name: 'a',
          email: 'a',
          id: 'child',
          date: '',
          subject: '',
          message: '',
          parents: ['parent'],
          files: ['web/src/a.ts', 'other/b.ts'].map((path) => ({
            path,
            added: 1,
            deleted: 0,
            binary: false,
          })),
          diff: '',
        })
        const run = inventory(reader, defaults.analysis.discovery)
        const enriched = run(c, 'subject only', selected)
        expect(reader.tree).toHaveBeenCalledExactlyOnceWith(inspected)
        expect(enriched.commit.files.map((file) => file.project)).toEqual([
          'web',
          '.',
        ])
        expect(enriched.commit.tags).toContain('Cross-project')
        expect(enriched.commit.tags).not.toContain('Configuration')
        expect(enriched.commit.trailers).toEqual([])
        expect(enriched.commit.coauthored).toBe(false)
      },
    )
  })
})
