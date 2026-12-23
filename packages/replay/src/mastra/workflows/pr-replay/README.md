# PR replay workflow

## Purpose

Wire a guidance variant through implementation, comparison, verification, scoring and complexity measurement.

## Structure

[workflow.ts](workflow.ts) binds the [steps](steps/README.md). [changes.ts](changes.ts) rebuilds candidate files. [trial.schema.ts](trial.schema.ts) defines the output.

**Implement** → **Compare and verify** → **Score acceptance** → **Measure complexity**

## Expectations

Keep the reference in the comparator. Reconstruct a fresh candidate from allowed edits for each evaluator. Register words before their dynamic graphs.

## Example

When adding a returned field, trace it through the step output, page returns, trial schema and paired evaluator.

**Check from root** · `pnpm exec vitest run packages/replay/src/mastra/workflows/pr-replay`
