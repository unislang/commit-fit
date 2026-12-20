# Score acceptance

## Purpose

Combine completion, change and verification evidence in one binary Mastra score.

## Structure

[Input](inputs.schema.ts) → [step](step.ts) → [output](outputs.schema.ts) · [barrel](index.ts) · [page](../../workflow.ts)

## Expectations

Require all three inputs. Keep costs and reference agreement out of this binary decision.

## Example

With `completed` and `passed` true but `changed` false, expect `acceptance = 0`.

**Check from root** · `pnpm exec vitest run steps/score-acceptance`
