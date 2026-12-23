# Compare the reference

## Purpose

Score exact agreement with the historical solution using only the proposed edits and a bound comparator.

## Structure

[Input](inputs.schema.ts) → [step](step.ts) → [output](outputs.schema.ts) · [barrel](index.ts) · [page](../../workflow.ts)

## Expectations

Keep reference contents in the bound comparator. Return only a fraction from 0 through 1.

## Example

Two editable paths with one exact match yield `referenceMatch = 0.5`.

**Check from root** · `pnpm exec vitest run steps/compare-reference`
