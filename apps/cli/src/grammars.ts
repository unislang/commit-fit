/** @file Load tree-sitter grammars once per process for configured languages that Babel does not parse. */

import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { Locate } from '@commit-fit/analysis/tree-sitter'
import type { GrammarSnapshot } from '@commit-fit/analysis'
import {
  isScriptSyntax,
  type GrammarSyntax,
  type Settings,
} from '@commit-fit/domain'

type Policy = Settings['analysis']['complexity']

/** The part of the tree-sitter loader that scans use. */
export type GrammarLoad = (options: {
  syntaxes: readonly GrammarSyntax[]
  locate: Locate | undefined
}) => Promise<{
  snapshot: (
    source: string,
    syntax: GrammarSyntax,
    mode: Policy['documentation'],
  ) => ReturnType<GrammarSnapshot>
}>

/**
 * Find a WebAssembly file beside the bundled CLI, where the build copies it.
 * @param file - Package and file name.
 * @returns Absolute path next to this module.
 */
export const bundled: Locate = (file) =>
  fileURLToPath(new URL('./' + file.file, import.meta.url))

/**
 * Choose where grammar files live: beside the bundle in a release, or in
 * installed packages when running from source.
 * @param exists - File check, replaceable in tests.
 * @returns A locator for the release, or undefined to use installed packages.
 */
export function locator(exists = existsSync) {
  return exists(
    bundled({ package: 'web-tree-sitter', file: 'web-tree-sitter.wasm' }),
  )
    ? bundled
    : undefined
}

/**
 * Create a grammar loader that shares each set of grammars across scans.
 * @param load - Tree-sitter loader, replaceable in tests.
 * @returns A function that loads the grammars a policy needs.
 */
export function grammarLoader(load: GrammarLoad) {
  const loads = new Map<string, Promise<GrammarSnapshot>>()
  /**
   * Load the grammars a policy needs, once per set of languages.
   * @param policy - Complexity settings whose language rules select grammars.
   * @returns A scorer for grammar languages, or undefined when measurement
   * is off or no grammar language is configured.
   * @throws When the runtime or a grammar cannot be loaded.
   */
  return async (policy: Policy) => {
    const syntaxes = [...new Set(policy.languages.map((rule) => rule.syntax))]
      .filter((syntax) => !isScriptSyntax(syntax))
      .sort()
    if (!policy.enabled || !syntaxes.length) return undefined
    const key = syntaxes.join(',')
    const pending =
      loads.get(key) ??
      load({ syntaxes, locate: locator() }).then(
        (parsers): GrammarSnapshot =>
          (source, syntax, settings) =>
            parsers.snapshot(source, syntax, settings.documentation),
      )
    loads.set(key, pending)
    return pending
  }
}

/**
 * Load the grammars a policy needs for this process. The parser is imported
 * on first use, so commands that never scan do not load it.
 */
export const loadGrammars = grammarLoader(async (options) => {
  const { treeSitterStructure } =
    await import('@commit-fit/analysis/tree-sitter')
  return treeSitterStructure(options)
})
