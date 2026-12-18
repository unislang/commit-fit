# Replay steps

## Purpose

Keep each reusable unit responsible for one action with explicit input and output contracts.

## Structure

- [implement-task/](implement-task/README.md) Run a single agent session with the selected guidance and collect its edits and telemetry.
- [compare-reference/](compare-reference/README.md) Score exact agreement with the historical solution using only the proposed edits and a bound comparator.
- [verify-implementation/](verify-implementation/README.md) Check proposed edits against the approved acceptance command or the exact-match fallback.
- [score-acceptance/](score-acceptance/README.md) Combine completion, change and verification evidence in one binary Mastra score.
- [measure-complexity/](measure-complexity/README.md) Evaluate the complexity of the proposed edits through an injected measurement callback.

## Expectations

Use a verb-led folder matching the literal step ID. Define one factory in `step.ts`, contracts in `inputs.schema.ts` and `outputs.schema.ts`, and exports in `index.ts`. Colocate a test for each file.

## Example

Run `pnpm exec vitest run scripts/mastra-conventions.test.ts` from the root to validate step structure.
