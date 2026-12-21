# Replay steps

## Purpose

Keep each reusable unit responsible for one action with explicit input and output contracts.

## Structure

| Step                                                     | Contract                                           |
| -------------------------------------------------------- | -------------------------------------------------- |
| [implement-task](implement-task/README.md)               | Guidance variant → edits and usage                 |
| [compare-reference](compare-reference/README.md)         | Edits → exact file agreement                       |
| [verify-implementation](verify-implementation/README.md) | Edits and agreement → verification result          |
| [score-acceptance](score-acceptance/README.md)           | Completion, change and verification → binary score |
| [measure-complexity](measure-complexity/README.md)       | Edits → measured paths and complexity              |

## Expectations

One action per verb-led folder. Match the literal ID to the folder. Colocate tests with all [four step files](../../../../../../../docs/development.md#mastra-conventions). Keep the barrel export-only.

## Example

To pass a field between steps, update both contracts and the [page definition](../workflow.ts). Add a test for a rejected input.

**Check from root** · `pnpm exec vitest run scripts/mastra-conventions.test.ts`
