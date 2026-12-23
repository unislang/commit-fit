# Verify the implementation

## Purpose

Check proposed edits against the approved acceptance command or the exact-match fallback.

## Structure

[Input](inputs.schema.ts) → [step](step.ts) → [output](outputs.schema.ts) · [barrel](index.ts) · [page](../../workflow.ts)

## Expectations

Use the supplied check when available. Let infrastructure errors propagate so they remain distinct from failed checks.

## Example

Without a check, `referenceMatch = 1` passes and a partial match fails.

**Check from root** · `pnpm exec vitest run steps/verify-implementation`
