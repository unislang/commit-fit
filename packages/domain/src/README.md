# Schema definitions and metrics

## Purpose

Centralize configuration, report shapes, grouping and search semantics.

## Structure

| Change              | Start here                                                                                         |
| ------------------- | -------------------------------------------------------------------------------------------------- |
| Input and discovery | [settings](settings.ts) · [discovery](discovery.ts) · [inventory](inventory.schema.ts)             |
| Published data      | [report](report.ts) · [role and grading policy](reporting.schema.ts) · [portfolio](portfolio.ts)   |
| Structural patterns | [patterns](patterns.ts)                                                                            |
| Controls            | [health](health.ts) · [automation](automation.ts) · [SBOM](sbom.ts)                                |
| Shared calculations | [metrics](metrics.ts) · [activity](activity.ts) · [paired trials](paired.ts) · [exports](index.ts) |

## Expectations

Keep defaults in schemas. Preserve ordered bucket boundaries, valid batch sizes and the distinction between absent and measured values.

Define each structural pattern once in [patterns](patterns.ts). A signature names syntax roles such as `loop` or `switch`, never parser node types, so any parser binding can evaluate it. Only the Babel binding exists today. Pattern identifiers are persisted as observation kinds and finding rules. Add new ones without renaming existing ones.

## Example

For new line ranges, check each boundary, the next value and the open upper bucket. `bucket(6, [0, 1, 5, 10])` yields `6–10`.

**Check from root** · `pnpm exec vitest run packages/domain/src/metrics.test.ts packages/domain/src/settings.test.ts`
