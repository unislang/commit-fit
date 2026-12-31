/** @file Test path roles, areas, tags and the scope shared by a patch. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defaults, type AnalysisSettings } from '@commit-fit/domain'
import { matchRules } from './analyze-commit.js'
import { classifyFiles, commonScope } from './commit-classify.js'

describe('commit-classify.ts', () => {
  const policy: AnalysisSettings = {
    ...defaults.analysis,
    components: [
      { match: 'services/billing/**', feature: 'Billing', scope: 'billing' },
      { match: 'ui/**', feature: 'Interface', scope: 'ui', area: 'Frontend' },
    ],
  }

  /**
   * Build file statistics for a path.
   * @param path - Repository path.
   * @returns A text file with one added line.
   */
  function file(path: string) {
    return { path, added: 1, deleted: 0, binary: false }
  }

  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('classifyFiles', () => {
    it.each([
      ['src/app.test.ts', 'test', 'Tests', 'src'],
      ['README.md', 'docs', 'Docs', '(root)'],
      ['src/app.ts', 'source', 'Product', 'src'],
      ['assets/logo.png', 'other', 'Product', 'assets'],
      ['package.json', 'other', 'Tooling', '(root)'],
      ['ui/button.ts', 'source', 'Frontend', 'ui'],
      ['services/billing/pay.ts', 'source', 'Product', 'services'],
    ] as const)(
      'should classify %s as %s in %s',
      (path, role, area, folder) => {
        const result = classifyFiles([file(path)], matchRules(), policy)

        expect(result.files).toEqual([
          { ...file(path), role, area, folder, ranges: [] },
        ])
        expect(result.paths).toEqual([path])
      },
    )

    it('should list rule tags first, then distinct role and tooling tags', () => {
      const result = classifyFiles(
        [
          'db/001.sql',
          'src/a.ts',
          'src/b.ts',
          'a.test.ts',
          'x.md',
          'go.mod',
        ].map(file),
        matchRules(),
        policy,
      )

      expect(result.tags).toEqual([
        'Database',
        'Code',
        'Tests',
        'Documentation',
        'Tooling',
      ])
    })

    it('should return no tags for an empty patch', () => {
      expect(classifyFiles([], matchRules(), policy)).toEqual({
        files: [],
        paths: [],
        tags: [],
      })
    })
  })

  describe('commonScope', () => {
    it.each([
      [
        'a component that owns every path',
        ['services/billing/a.ts', 'services/billing/b.ts'],
        { scope: 'billing', configured: 'Billing' },
      ],
      [
        'a feature folder under a feature root',
        ['packages/core/a.ts', 'packages/core/b/c.ts'],
        { scope: 'packages', feature: 'core' },
      ],
      [
        'a file directly under a feature root',
        ['src/a.ts'],
        { scope: 'src', feature: undefined },
      ],
      [
        'a folder outside the feature roots',
        ['tools/x/a.ts', 'tools/y/b.ts'],
        { scope: 'tools', feature: undefined },
      ],
      ['a root file', ['README.md'], { scope: 'repo', feature: undefined }],
      [
        'the repository for several folders',
        ['src/a.ts', 'docs/b.md'],
        { scope: 'repo' },
      ],
      [
        'the repository when a component owns only part',
        ['services/billing/a.ts', 'ui/b.ts'],
        { scope: 'repo' },
      ],
      ['the repository for an empty patch', [], { scope: 'repo' }],
      ['the repository for an empty path', [''], { scope: 'repo' }],
    ])('should select %s', (_, paths, expected) => {
      expect(commonScope(paths, matchRules(), policy)).toEqual(expected)
    })
  })
})
