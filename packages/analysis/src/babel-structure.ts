/** @file Measure the structural patterns of one source version with Babel. */

import * as ast from '@babel/types'
import {
  patternEntries,
  type Settings,
  type ScriptSyntax,
} from '@commit-fit/domain'
import { babelAdapter, functionLabel } from './babel-binding.js'
import { parseModule } from './complexity.js'
import { functionNames } from './function-names.js'
import { structure } from './structure.js'

type Policy = Settings['analysis']['complexity']
type Syntax = ScriptSyntax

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
  syntax: Syntax,
  mode: Policy['documentation'],
) {
  const shape = structure(babelAdapter(mode), patternEntries)
  const names = functionNames()
  ast.traverse(parseModule(source, syntax), {
    /**
     * Enter a node, naming functions.
     * @param node - Node being entered.
     * @param ancestors - Enclosing nodes.
     */
    enter(node, ancestors) {
      if (ast.isFunction(node))
        names.enter(functionLabel(node, ancestors.at(-1)?.node))
      shape.enter(node, names.current(), ancestors)
    },
    /**
     * Leave a node, closing function scopes.
     * @param node - Node being left.
     * @param ancestors - Enclosing nodes supplied by Babel.
     */
    exit(node, ancestors) {
      shape.exit(node, ancestors)
      if (ast.isFunction(node)) names.leave()
    },
  })
  return shape.measurements
}
