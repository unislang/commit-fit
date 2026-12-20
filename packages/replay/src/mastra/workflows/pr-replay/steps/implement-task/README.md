# Implement the task

## Purpose

Run a single agent session with the selected guidance and collect its edits and telemetry.

## Structure

[Input](inputs.schema.ts) → [step](step.ts) → [output](outputs.schema.ts) · [barrel](index.ts) · [page](../../workflow.ts)

## Expectations

Clone the base for every run. Supply only the selected guidance, editable files, context and step budget. Derive `changed` from the actual edit set.

## Example

Write the original text back and confirm the result has no edits. A deletion uses `content: null`.

**Check from root** · `pnpm exec vitest run steps/implement-task`
