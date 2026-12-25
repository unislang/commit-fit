# Schema definitions and metrics

## Purpose

Centralize configuration, report shapes, grouping and search semantics.

## Structure

| Change              | Start here                                                                                                                                                       |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Input and discovery | [settings](settings.ts) · [discovery](discovery.ts) · [inventory](inventory.schema.ts)                                                                           |
| Published data      | [report](report.ts) · [role and grading policy](reporting.schema.ts) · [portfolio](portfolio.ts)                                                                 |
| Structural patterns | [catalog](patterns.ts) · [contributions](patterns/README.md) · [schema](pattern-schema.ts) · [query printer](pattern-query.ts) · [examples](pattern-examples.ts) |
| Controls            | [health](health.ts) · [automation](automation.ts) · [SBOM](sbom.ts)                                                                                              |
| Shared calculations | [metrics](metrics.ts) · [activity](activity.ts) · [paired trials](paired.ts) · [exports](index.ts)                                                               |

## Expectations

Keep defaults in schemas. Preserve ordered bucket boundaries, valid batch sizes and the distinction between absent and measured values.

Define each structural pattern once, in its own file under [patterns](patterns/README.md), and register it in the [catalog](patterns.ts). The folder guide is the contribution checklist. A signature is a nested node query plus a measure of one capture. The query names syntax roles such as `loop` or `case`, never parser node types. The [schema](pattern-schema.ts) checks where each capture sits: `span` and `depth` measure the root, `count` measures a direct child, and `missing` needs an optional `?` child. Children without a quantifier, or with `+`, must be present for a match.

`printQuery` renders a query in tree-sitter syntax for any binding. An optional `SyntaxLayout` places a child role the way a real grammar does: inside a wrapper node (`via`) or as the preceding sibling. With the tree-sitter TypeScript layout, `Switch Statements` becomes `(switch_statement (switch_body (switch_case)* @case)?) @switch`, and missing documentation becomes `((comment)? @documentation . (function_declaration) @function)`. The Babel and tree-sitter evaluators produce the same measurements. Pattern identifiers are persisted as observation kinds and finding rules. Add new ones without renaming existing ones.

## Example

For new line ranges, check each boundary, the next value and the open upper bucket. `bucket(6, [0, 1, 5, 10])` yields `6–10`.

**Check from root** · `pnpm exec vitest run packages/domain/src/metrics.test.ts packages/domain/src/settings.test.ts`
