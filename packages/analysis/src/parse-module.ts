/** @file Parse JavaScript and TypeScript modules with the Babel plugins their dialect needs. */

import { parse } from '@babel/parser'
import type { ScriptSyntax } from '@commit-fit/domain'

/** Babel parser plugins that each script dialect needs. */
const dialectPlugins: Record<ScriptSyntax, readonly ('typescript' | 'jsx')[]> =
  {
    js: [],
    jsx: ['jsx'],
    ts: ['typescript'],
    tsx: ['typescript', 'jsx'],
  }

/**
 * Parse one module using the repository's configured dialect.
 * @param source - Committed source text.
 * @param syntax - JS or TS dialect with optional JSX support.
 * @returns Babel syntax tree for structural, import and patch analysis.
 * @throws If the source is invalid for this dialect.
 */
export function parseModule(source: string, syntax: ScriptSyntax) {
  return parse(source, {
    sourceType: 'unambiguous',
    allowReturnOutsideFunction: true,
    plugins: [...dialectPlugins[syntax]],
  })
}
