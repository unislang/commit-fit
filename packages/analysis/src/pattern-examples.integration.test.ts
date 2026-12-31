/** @file Verify that every contributed pattern reports its examples as pinned with tree-sitter, and identically with Babel for JavaScript and TypeScript. */

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import {
  defaults,
  isScriptSyntax,
  patternExamplesSchema,
  patternIds,
  patternSlug,
  type PatternExample,
} from '@commit-fit/domain'
import { measureStructure } from './babel-structure.js'
import { growth } from './structure.js'
import { treeSitterStructure } from './tree-sitter.js'

describe('pattern-examples.ts', () => {
  const folder = 'packages/domain/src/patterns'
  const files = readdirSync(folder).filter((name) =>
    name.endsWith('.examples.json'),
  )
  const catalog = files.map((file) => ({
    file,
    ...patternExamplesSchema.parse(
      JSON.parse(readFileSync(join(folder, file), 'utf8')),
    ),
  }))
  const cases = catalog.flatMap(({ pattern, examples }) =>
    examples.map((example) => [pattern, example.name, example] as const),
  )
  // Babel reads only JavaScript and TypeScript, so only they have a second parser.
  const scripts = cases.flatMap(([pattern, name, example]) => {
    const { syntax } = example
    return isScriptSyntax(syntax)
      ? [[pattern, name, { ...example, syntax }] as const]
      : []
  })
  let ts: Awaited<ReturnType<typeof treeSitterStructure>>

  /**
   * Join an example's lines into the source text a parser reads.
   * @param example - Example whose lines to join.
   * @returns Source text.
   */
  const sourceOf = (example: PatternExample) => example.source.join('\n')

  /**
   * Keep what a scan reports for one pattern when a change adds the example.
   * @param measured - Measurements of the example source.
   * @param pattern - Pattern identifier.
   * @param example - Example whose settings and mode apply.
   * @returns Reported line and value per finding, in traversal order.
   */
  function reports(
    measured: ReturnType<typeof measureStructure>,
    pattern: string,
    example: PatternExample,
  ) {
    const policy = {
      ...defaults.analysis.complexity,
      ...example.settings,
      documentation: example.documentation,
    }
    return growth(
      { measurements: new Map() },
      { measurements: measured },
      policy,
    )
      .filter((o) => o.kind === pattern)
      .map((o) => ({ line: o.line, value: o.after }))
  }

  /**
   * Reduce one pattern's measurements to comparable rows, below threshold included.
   * @param measured - Measurements of the example source.
   * @param pattern - Pattern identifier.
   * @returns Function key, line, value and sorted missing elements per measurement.
   */
  function readings(
    measured: ReturnType<typeof measureStructure>,
    pattern: string,
  ) {
    return [...measured]
      .filter(([, m]) => m.kind === pattern)
      .map(([key, m]) => [
        key,
        m.line,
        m.value,
        ...[...(m.missing ?? [])].sort(),
      ])
  }

  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)
  beforeAll(async () => {
    ts = await treeSitterStructure()
  })
  afterAll(() => {
    ts.dispose()
  })

  describe('catalog', () => {
    it('should give every pattern one examples file named after it', () => {
      expect(catalog.map((c) => c.pattern).sort()).toEqual(
        [...patternIds].sort(),
      )
      expect(catalog.map((c) => c.file)).toEqual(
        catalog.map((c) => patternSlug(c.pattern) + '.examples.json'),
      )
    })

    it.each(patternIds)(
      'should define and test %s beside its examples',
      (id) => {
        const base = join(folder, patternSlug(id))
        expect(existsSync(base + '.ts')).toBe(true)
        expect(existsSync(base + '.test.ts')).toBe(true)
      },
    )
  })

  describe('examples', () => {
    it.each(scripts)(
      'should report %s · %s as pinned with Babel',
      (pattern, _, example) => {
        const { syntax, documentation } = example
        const measured = measureStructure(
          sourceOf(example),
          syntax,
          documentation,
        )
        expect(reports(measured, pattern, example)).toEqual(example.reports)
      },
    )

    it.each(cases)(
      'should report %s · %s as pinned with tree-sitter',
      (pattern, _, example) => {
        const { syntax, documentation } = example
        const measured = ts.measure(sourceOf(example), syntax, documentation)
        expect(reports(measured, pattern, example)).toEqual(example.reports)
      },
    )

    it.each(scripts)(
      'should measure every function in %s · %s alike with both parsers',
      (pattern, _, example) => {
        const source = sourceOf(example)
        const { syntax, documentation } = example
        expect(
          readings(ts.measure(source, syntax, documentation), pattern),
        ).toEqual(
          readings(measureStructure(source, syntax, documentation), pattern),
        )
      },
    )
  })
})
