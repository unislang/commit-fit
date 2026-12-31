/** @file Measure the structural patterns of one source version with Babel. */

import type { DocumentationMode, ScriptSyntax } from '@commit-fit/domain'
import { babelSnapshot } from './complexity.js'

/**
 * Measure every structural pattern in one source version, naming functions
 * the way complexity analysis does.
 * @param source - Source text.
 * @param syntax - Parser dialect.
 * @param mode - Which functions need documentation.
 * @returns Measurements keyed by function name and pattern.
 * @throws If the source is invalid for this dialect.
 */
export function measureStructure(
  source: string,
  syntax: ScriptSyntax,
  mode: DocumentationMode,
) {
  return babelSnapshot(source, syntax, mode).shape.measurements
}
