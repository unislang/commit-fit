/** @file Regress false positives from Commit Fit's own fixtures and preserve executable test signals. */

import { describe, it, vi, expect } from 'vitest'
import { defaults, type SourcePair } from '@commit-fit/domain'
import { analyze } from './analyze-commit.js'
import { dialectOf, parseModule, patchSignals } from './patch-signals.js'

describe('patch-signals.ts', () => {
  /**
   * Serve a complete post-image unless a case supplies its own reader.
   * @param source - Post-image with both context and changed lines.
   * @param path - File path the post-image belongs to.
   * @param read - Override for a missing or oversized source batch.
   * @returns The override, or a reader that returns the post-image.
   */
  function reader(
    source: string,
    path: string,
    read?: (paths: string[]) => Map<string, SourcePair>,
  ) {
    return read ?? (() => new Map([[path, { before: '', after: source }]]))
  }

  /**
   * Analyze the selected lines against a complete file on the new side.
   * @param source - Post-image with both context and changed lines.
   * @param path - File path for language and test matching.
   * @param first - First added line in the post-image.
   * @param read - Override for a missing or oversized source batch.
   * @returns Findings attributable to the selected lines.
   */
  function check(
    source: string,
    path = 'app.test.ts',
    first = 1,
    read?: (paths: string[]) => Map<string, SourcePair>,
  ) {
    const lines = source.split('\n').slice(first - 1)
    const diff = [
      'diff --git a/file b/file',
      '@@ -0,0 +' + String(first) + ',' + String(lines.length) + ' @@',
      ...lines.map((l) => '+' + l),
    ].join('\n')
    return analyze(
      {
        id: 'new',
        parents: ['old'],
        date: 'today',
        name: 'A',
        email: '',
        subject: 'test: verify',
        message: '',
        files: [{ path, added: lines.length, deleted: 0, binary: false }],
        diff,
      },
      null,
      defaults.analysis,
      0,
      { load: reader(source, path, read) },
    ).findings
  }

  describe('parseModule', () => {
    it.each([
      ['js', 'return 1'],
      ['jsx', 'const a = <b />'],
      ['ts', 'const a: number = 1'],
      ['tsx', 'const a: unknown = <b />'],
    ] as const)('should parse %s source %j', (syntax, source) => {
      expect(parseModule(source, syntax).program.body).toHaveLength(1)
    })

    it.each([
      ['js', 'const a: number = 1'],
      ['js', 'const a = <b />'],
      ['jsx', 'const a: number = 1'],
      ['ts', 'const a = <b />'],
    ] as const)('should reject %s source %j', (syntax, source) => {
      expect(() => parseModule(source, syntax)).toThrow(SyntaxError)
    })
  })

  describe('dialectOf', () => {
    const languages = [
      { match: '**/*.py', syntax: 'python' },
      { match: '**/*.tsx', syntax: 'tsx' },
      { match: '**/*.ts*', syntax: 'ts' },
    ] as const

    it.each([
      ['src/view.tsx', 'tsx'],
      ['src/main.ts', 'ts'],
      ['job.py', undefined],
      ['README.md', undefined],
    ] as const)('should read the dialect of %s as %s', (path, expected) => {
      const matches = vi.fn((candidate: string, globs: string[]) =>
        globs.some((glob) =>
          candidate.endsWith(glob.replace('**/*', '').replace('*', '')),
        ),
      )
      expect(dialectOf(path, languages, matches)).toBe(expected)
      expect(matches).toHaveBeenCalledWith(path, ['**/*.py'])
    })
  })

  describe('patchSignals', () => {
    it('should reject non-progressing syntax batches', () => {
      const policy = {
        ...defaults.analysis,
        complexity: { ...defaults.analysis.complexity, batchFiles: 0 },
      }
      expect(() => patchSignals([], new Map(), policy, () => false)).toThrow(
        'batch size',
      )
    })
    it('should keep executable operations in tests without flagging strings, regexes, comments or unchanged calls', () => {
      const fixture = [
        "writeFileSync(file, 'const x = eval(input)')",
        "const sample = '+it.skip()'",
        '/*',
        'eval(comment)',
        '*/',
        'const pattern=/eval(input)/',
        '// object.innerHTML = html',
      ]
      expect(check(fixture.join('\n'))).toEqual([])
      const hits = check(
        [
          ...fixture,
          'const text = ' + '\u0060' + 'example ${eval(input)}' + '\u0060',
          'test.skip(condition, "why")',
          'document.body.innerHTML = content',
        ].join('\n'),
      )
      expect(hits).toMatchObject([
        {
          rule: 'Dynamic execution',
          severity: 'high',
          location: { basis: 'syntax', test: true, line: 8 },
        },
        {
          rule: 'Dynamic execution',
          severity: 'medium',
          location: { line: 10 },
        },
        { rule: 'Disabled checks', location: { line: 9 } },
      ])
      expect(check('eval(x)\n// eval(y)', undefined, 2)).toEqual([])
      expect(
        check("obj['skip'](); const f = () => 1; f(); // .skip()"),
      ).toEqual([])
      expect(
        check('window.eval(x); document.body.innerHTML = html', 'view.jsx'),
      ).toMatchObject([{ severity: 'high' }, { severity: 'high' }])
      expect(
        check(
          'const x=<span/>; service?.execSync(cmd);test?.skip(true)',
          'view.tsx',
        ),
      ).toHaveLength(2)
      expect(check('eval?.(input)\nexecSync(command)')).toHaveLength(1)
    })
    it('should mark pattern-only evidence, skip non-code paths and preserve source errors', () => {
      expect(check('eval(input)', 'notes.md')).toEqual([])
      expect(check('eval(input)', 'app.py')).toMatchObject([
        { location: { basis: 'pattern' } },
      ])
      expect(check('eval(input) {')).toMatchObject([
        { location: { basis: 'pattern' } },
      ])
      expect(check('eval(input)', 'test.js', 1, () => new Map())).toMatchObject(
        [{ location: { basis: 'pattern' } }],
      )
      const read = vi.fn(() => {
        throw Error('source unavailable')
      })
      expect(() => check('eval(input)', 'app.ts', 1, read)).toThrow(
        'source unavailable',
      )
      expect(check('eval(input)', 'odd\nname.ts', 1, read)).toHaveLength(1)
      expect(read).toHaveBeenCalledExactlyOnceWith(expect.any(Array))
    })
  })
})
