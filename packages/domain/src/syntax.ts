/** @file Name the source languages that complexity analysis can parse, and which parser reads each. */

/** Dialects Babel parses: JavaScript and TypeScript, with or without JSX. */
export const scriptSyntaxes = ['js', 'jsx', 'ts', 'tsx'] as const

/** Languages read with a tree-sitter grammar loaded at run time. */
export const grammarSyntaxes = ['go', 'python'] as const

/** Every language a complexity rule may select. */
export const syntaxes = [...scriptSyntaxes, ...grammarSyntaxes] as const

export type Syntax = (typeof syntaxes)[number]
export type ScriptSyntax = (typeof scriptSyntaxes)[number]
export type GrammarSyntax = (typeof grammarSyntaxes)[number]

const scripts = new Set<string>(scriptSyntaxes)

/**
 * Check whether Babel parses a language.
 * @param syntax - Language selected by a complexity rule.
 * @returns True for JavaScript and TypeScript dialects.
 */
export function isScriptSyntax(syntax: Syntax): syntax is ScriptSyntax {
  return scripts.has(syntax)
}
