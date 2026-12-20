# Measure complexity

## Purpose

Evaluate the complexity of the proposed edits through an injected measurement callback.

## Structure

[Input](inputs.schema.ts) → [step](step.ts) → [output](outputs.schema.ts) · [barrel](index.ts) · [page](../../workflow.ts)

## Expectations

Pass edits to the injected evaluator. Preserve null scores for unavailable sources and retain measured paths for comparable pairs.

## Example

A change from 7 to 4 yields `complexityDelta = -3`. An excluded file stays unmeasured.

**Check from root** · `pnpm exec vitest run steps/measure-complexity`
