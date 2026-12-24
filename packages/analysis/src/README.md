# Analysis pipeline

## Purpose

Compute per-change measurements and aggregate them using the scanned revision graph.

## Structure

| Change                                          | Start here                                                                                                |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Patch and classification                        | [patch reader](patch-reader.ts) · [analyze-commit](analyze-commit.ts) · [patch-signals](patch-signals.ts) |
| [Change impact](../../../docs/change-impact.md) | [imports](import-graph.ts) · [traversal](impact.ts) · [line evidence](line-coverage.ts)                   |
| Function changes                                | [complexity](complexity.ts) · [structure](structure.ts) · [contracts](function-contract.ts)               |
| Syntax roles                                    | [Babel binding](babel-binding.ts)                                                                         |
| Historical projects                             | [inventory](inventory.ts) · [dependencies](dependencies.ts)                                               |
| Health and metadata                             | [health](health.ts) · [automation](automation.ts) · [SBOM](sbom.ts)                                       |
| Corrective links                                | [contributor profiles](contributor-profiles.ts) · [public API](index.ts)                                  |

## Expectations

Use `CoverageStatus` from `@commit-fit/analysis` when consuming line evidence. Narrow `LineEvidence` before reading counters. Unknown coverage has no counters.

Preserve parent-first order and the distinction between baseline and new findings. Use the returned `commit` from inventory and the returned value of `measureComplexity`.

## Example

Structure compiles any ordered catalog of `[id, pattern]` entries, rejects misplaced captures, then evaluates each query through a `SyntaxAdapter`. The adapter supplies four readers: roles, child counts, line spans and the function contract. Structure imports no parser. `babelAdapter(mode)` in the [Babel binding](babel-binding.ts) maps roles to Babel node types, counts runtime parameters and reads missing JSDoc through the [function contract](function-contract.ts). Supporting another parser, such as tree-sitter, means writing an adapter. Structure and the catalog stay unchanged. For a new structural warning, compare a growing function with an unchanged one. Assert the path, symbol, source line and before/after measurements.

**Check from root** · `pnpm exec vitest run packages/analysis/src/complexity.test.ts packages/analysis/src/structure.test.ts`

[Module structure](module-structure.ts) groups import cycles and reports file fan-in, fan-out and folder locality. [Interpret the evidence](../../../docs/change-impact.md#module-boundaries) before treating a dependency as a design issue.
