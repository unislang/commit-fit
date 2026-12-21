/** @file Test patch classification and line range accuracy. */

import { describe, beforeEach, afterEach, it, vi } from 'vitest'
import assert from 'node:assert/strict'
import { analyze, patchReader } from '@commit-fit/analysis'
import { settingsSchema } from '@commit-fit/domain'
import { defaults } from '@commit-fit/domain'

describe('analyze-commit.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('patchReader', () => {
    it('should separate edits and skip context and binary data', () => {
      const result = analyze({
        id: 'sample',
        name: 'Sample',
        email: 'sample@example.org',
        parents: [],
        date: '2025-01-01',
        subject: 'Adjust logic',
        message: '',
        files: [
          { path: 'logo.png', binary: true, added: 0, deleted: 0 },
          { path: 'app.ts', binary: false, added: 3, deleted: 2 },
        ],
        diff: [
          'diff --git a/logo.png b/logo.png',
          'Binary files a/logo.png and b/logo.png differ',
          'diff --git a/app.ts b/app.ts',
          '--- a/app.ts',
          '+++ b/app.ts',
          '@@ -4,4 +4,5 @@',
          ' unchanged',
          '-old',
          '+first',
          '+second',
          ' context',
          '-remove',
          '+replace',
          '\\ No newline at end of file',
        ].join('\n'),
      })
      assert.deepEqual(
        result.files.map((f) => f.role),
        ['other', 'source'],
      )
      assert.deepEqual(result.files[0]?.ranges, [])
      assert.deepEqual(result.files[1]?.ranges, [
        { oldStart: 5, newStart: 5, deleted: 1, added: 2 },
        { oldStart: 7, newStart: 8, deleted: 1, added: 1 },
      ])
    })
  })

  describe('analyze', () => {
    it('should select types and scopes across subjects, folders and file kinds', () => {
      const base = {
        id: 'a',
        email: '',
        name: 'User',
        parents: [],
        date: 'today',
        message: '',
        subject: '',
        diff: '',
        files: [],
      }
      const fileA = { path: 'a', added: 1, deleted: 0, binary: false }
      const scanned = patchReader([fileA], 0).result()
      assert.throws(
        () => analyze(base, null, undefined, undefined, { scanned }),
        /count mismatch/,
      )
      assert.throws(
        () =>
          analyze(
            { ...base, files: [{ ...fileA, path: 'b' }] },
            null,
            undefined,
            undefined,
            { scanned },
          ),
        /order mismatch/,
      )
      for (const [subject, path, type] of [
        ['', 'test/x.ts', 'test'],
        ['', 'docs.md', 'docs'],
        ['', 'package.json', 'build'],
        ['add item', 'app.ts', 'feat'],
        ['fix bug', 'src/app.ts', 'fix'],
        ['regression', 'a', 'regression'],
        ['broken', 'x', 'defect'],
        ['refactor', 'x', 'refactor'],
        ['speed up', 'x', 'perf'],
        ['revert', 'x', 'revert'],
        ['update', 'x', 'chore'],
        ['docs(api)!: notes', 'x', 'docs'],
      ] as const) {
        const c = analyze({
          ...base,
          subject,
          files: [{ path, added: 2, deleted: 0, binary: false }],
        })
        assert.equal(c.type, type)
      }
      assert.equal(analyze({ ...base, parents: ['a', 'b'] }).type, 'merge')
      const diff =
        'diff --git a/x b/x\n@@ -0,0 +1,3 @@\n+const unsafe=eval(input)\n+it.skip()\n+function a() {}'
      assert.throws(() => analyze({ ...base, diff }), /Unmatched/)
      const patch = {
        ...base,
        files: ['🍎', 'src/ui.ts', 'i.md', 'j.ts'].map((path) => ({
          path,
          added: 100,
          deleted: 2,
          binary: false,
        })),
        message: 'BREAKING CHANGE: x\nFixes: a1111111\nReverts: b1111111',
        diff,
      }
      const change = analyze(patch)
      assert.match(change.summary, /unsafe/)
      assert.match(change.title, /repo\)!/)
      assert.deepEqual(
        change.findings.map((f) => f.rule),
        ['Large patch', 'Test gap', 'Dynamic execution', 'Disabled checks'],
      )
      const review = {
        type: 'feat',
        feature: 'ui',
        description: 'mock',
        summary: 'checked',
        findings: [{ detail: 'test', severity: 'high' }],
      } as const
      const ai = { ...review, findings: [...review.findings] }
      assert.equal(analyze(patch, ai).reviewed, 'full')
      assert.ok(
        analyze(patch, {
          ...ai,
          findings: [
            { detail: 'incorrect guard', category: 'defect', severity: 'high' },
          ],
        }).findings.some((f) => f.rule === 'DIFF defect signal'),
      )
      assert.equal(
        analyze({ ...patch, diff: 'x'.repeat(16001) }, ai).reviewed,
        'partial',
      )
    })
    it('should respect configured component rules in unconventional directories', () => {
      const { analysis } = settingsSchema.parse({
        analysis: {
          components: [
            {
              match: 'engine/units/**',
              scope: 'jobs',
              feature: 'Scheduler',
              area: 'Batch',
            },
          ],
          folderDepth: 2,
          tests: ['**/verify/**'],
          code: ['**/*.abc'],
          docs: [],
          tooling: ['**/rules.abc'],
          featureRoots: [],
          testGap: 1,
          largePatch: 3,
          disabledChecks: false,
          dynamicExecution: false,
        },
      })
      /**
       * Build a minimal changed-file statistic.
       * @param path - Git path.
       * @returns File fixture.
       */
      const file = (path: string) => ({
        path,
        added: 3,
        deleted: 0,
        binary: false,
      })
      const patch = {
        id: '1',
        email: 'owner',
        name: 'n',
        date: 'now',
        parents: [],
        message: '',
        subject: 'update',
        files: [file('engine/units/main.abc')],
        diff: 'diff --git a/x b/x\n@@ -0,0 +1 @@\n+eval(it.skip())',
      }
      const c = analyze(patch, null, analysis)
      assert.equal(c.files[0]?.area, 'Batch')
      assert.equal(c.files[0].folder, 'engine/units')
      assert.equal(c.feature, 'Scheduler')
      assert.equal(c.title, 'chore(jobs): update')
      assert.deepEqual(
        c.findings.map((f) => f.rule),
        ['Large patch', 'Test gap'],
      )
      const checked = analyze(
        { ...patch, files: [...patch.files, file('verify/foo.abc')] },
        null,
        analysis,
      )
      assert.equal(checked.findings.length, 1)
      assert.equal(
        analyze({ ...patch, files: [file('rules.abc')] }, null, analysis).type,
        'build',
      )
    })
    it('should combine manifest, tooling and custom tags', () => {
      const patch = {
        id: 'a',
        date: '2025-02-01',
        name: 'sample',
        email: 'e',
        parents: [],
        subject: 'fix: build',
        message: '',
        diff: '',
        files: [
          'pom.xml',
          'services/api/pom.xml',
          'ui/package.json',
          'ui/yarn.lock',
          'test/a.ts',
          'README.md',
          'src/x.ts',
        ].map((path) => ({ path, binary: false, added: 1, deleted: 0 })),
      }
      const commit = analyze(patch)
      assert.equal(commit.type, 'fix')
      assert.deepEqual(commit.tags, [
        'Node manifest',
        'Maven manifest',
        'Dependency lock',
        'Tooling',
        'Tests',
        'Documentation',
        'Code',
      ])
      assert.deepEqual(
        analyze(patch, null, {
          ...defaults.analysis,
          tagRules: { Platform: ['services/**'] },
        }).tags,
        ['Platform', 'Tooling', 'Tests', 'Documentation', 'Code'],
      )
    })
    it('should use all paths for scope and describes large changes using the dominant folders', () => {
      const paths = [
        '.env.example',
        'apps/cli/index.ts',
        'packages/a/a.ts',
        'packages/b/b.ts',
        'apps/cli/b.ts',
        'docs/cache.md',
      ]
      const patch = {
        id: 'root',
        date: 'today',
        subject: 'chore: import workspace',
        parents: [],
        email: '',
        name: '',
        message: '',
        diff: '',
        files: paths.map((path) => ({
          path,
          added: 1,
          deleted: 0,
          binary: false,
        })),
      }
      const c = analyze(patch)
      assert.equal(c.title, 'chore(repo): import workspace')
      assert.equal(c.feature, 'repo')
      assert.match(c.summary, /6 files in 4 folder groups/)
      assert.match(c.summary, /apps \(2\), packages \(2\)/)
      assert.equal(
        analyze({ ...patch, files: [...patch.files].reverse() }).summary,
        c.summary,
      )
      assert.equal(
        analyze({ ...patch, subject: 'chore(platform): import' }).scope,
        'platform',
      )
      assert.equal(
        analyze({ ...patch, files: patch.files.slice(2, 4) }).scope,
        'repo',
      )
      const local = analyze({
        ...patch,
        files: patch.files.filter((f) => f.path.startsWith('apps/')),
      })
      assert.equal(local.scope, 'apps')
      assert.equal(local.feature, 'cli')
      assert.equal(analyze({ ...patch, files: [] }).scope, 'repo')
    })
    it('should keep a meaningful title ending and never splits a surrogate in a long token', () => {
      const base = {
        id: 'a',
        email: '',
        name: 'User',
        parents: [],
        date: 'today',
        message: '',
        diff: '',
        files: [],
      }
      const subject =
        'refactor(analysis): simplify top findings and retain elevated residual risk'
      const title = analyze({ ...base, subject }).title
      assert.match(title, /^refactor\(analysis\): simplify .* … residual risk$/)
      assert.ok(title.length <= 72)
      assert.equal(analyze({ ...base, subject: title }).title, title)
      const heading = 'feat(web)!: '
      const exact = heading + 'x'.repeat(72 - heading.length)
      assert.equal(analyze({ ...base, subject: exact }).title, exact)
      const long = analyze({
        ...base,
        subject: heading + '🚀'.repeat(60),
      }).title
      assert.ok(long.length <= 72)
      assert.match(long, /^feat\(web\)!: (🚀)+…$/u)
      assert.match(
        analyze({ ...base, subject: 'fix(app): avoid ' + 'x'.repeat(90) })
          .title,
        /avoid…$/,
      )
    })
  })
})
