# Analysis pipeline

## Purpose

Compute per-change measurements and aggregate them using the scanned revision graph.

## Structure

| Change                                          | Start here                                                                                                                                                                                                                                          |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Patch and classification                        | [patch reader](patch-reader.ts) · [analyze-commit](analyze-commit.ts) · [classification](commit-classify.ts) · [description](commit-describe.ts) · [patch-signals](patch-signals.ts)                                                                |
| [Change impact](../../../docs/change-impact.md) | [imports](import-graph.ts) · [references](import-graph-references.ts) · [targets](import-graph-targets.ts) · [traversal](impact.ts) · [line evidence](line-coverage.ts)                                                                             |
| Function changes                                | [complexity](complexity.ts) · [module parser](parse-module.ts) · [batched measurement](complexity-measure.ts) · [structure](structure.ts) · [Babel structure](babel-structure.ts) · [contracts](function-contract.ts) · [JSDoc gaps](jsdoc-gaps.ts) |
| Syntax roles                                    | [Babel binding](babel-binding.ts) · [grammar adapter](tree-sitter-adapter.ts) · [TypeScript grammar](tree-sitter-binding.ts) · [Python grammar](tree-sitter-python.ts) · [Go grammar](tree-sitter-go.ts) · [names](function-names.ts)               |
| Historical projects                             | [inventory](inventory.ts) · [projects](inventory-projects.ts) · [dependencies](dependencies.ts)                                                                                                                                                     |
| Health and metadata                             | [health](health.ts) · [automation](automation.ts) · [SBOM](sbom.ts)                                                                                                                                                                                 |
| Corrective links                                | [contributor profiles](contributor-profiles.ts) · [public API](index.ts)                                                                                                                                                                            |

## Expectations

Use `CoverageStatus` from `@commit-fit/analysis` when consuming line evidence. Narrow `LineEvidence` before reading counters. Unknown coverage has no counters.

Preserve parent-first order and the distinction between baseline and new findings. Use the returned `commit` from inventory and the returned value of `measureComplexity`.

## Example

Structure compiles any ordered catalog of `[id, pattern]` entries, rejects misplaced captures, then evaluates each query through a `SyntaxAdapter`. The adapter supplies four readers: roles, child counts, line spans and the function contract. Roles receive the traversal context, so Babel, whose nodes have no parent links, can tell the `if` of an `else if`, a `branch`, from a nested conditional. Structure imports no parser. `babelAdapter(mode)` in the [Babel binding](babel-binding.ts) maps roles to Babel node types, counts runtime parameters and reads missing JSDoc through the [function contract](function-contract.ts). [`@commit-fit/analysis/tree-sitter`](tree-sitter.ts) is the second adapter. It uses the WebAssembly build of [tree-sitter](https://tree-sitter.github.io/) with the TypeScript and TSX grammars, so nothing is compiled at install time. It is kept out of the package index. Each grammar is a `GrammarLanguage` description: node types per role, a layout, parameter and name readers, an optional documentation contract, the decision nodes and operators that the shared scorer counts, and an optional `continues` test for a conditional that continues a chain, as in a TypeScript or Go `else if`. Python binds its own `elif_clause` to `branch` instead. `grammarReader` turns a description into the evaluator's adapter. `measureComplexity` takes an optional `GrammarSnapshot` for languages Babel does not parse. The CLI loads the Python and Go grammars once per process and ships their `.wasm` beside the bundle, while JavaScript and TypeScript stay on Babel. On the repository's own sources, the tree-sitter TypeScript scorer gives Babel's score for every function. `treeSitterStructure()` loads the grammars once, and `measure`, `parse` and `query` then run synchronously. [Its tests](tree-sitter.test.ts) require identical measurements to Babel on edge-case syntax in every documentation mode. They also compile every printed pattern query against both grammars. Three cases differ between the printed query and the adapter, because a query cannot express them without predicates: a `this` annotation, a bare `x => x` parameter, and the `if` of an `else if`, which a conditional query also matches. Structure and the catalog stay unchanged. The [examples suite](pattern-examples.integration.test.ts) runs each [contributed pattern's](../../domain/src/patterns/README.md) samples through both evaluators and requires the pinned findings from each. For a new structural warning, compare a growing function with an unchanged one. Assert the path, symbol, source line and before/after measurements.

**Check from root** · `pnpm exec vitest run packages/analysis/src/complexity.test.ts packages/analysis/src/structure.test.ts`

[Module structure](module-structure.ts) groups import cycles and reports file fan-in, fan-out and folder locality. [Interpret the evidence](../../../docs/change-impact.md#module-boundaries) before treating a dependency as a design issue.
