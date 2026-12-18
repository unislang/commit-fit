# Score acceptance

## Purpose

Combine completion, change and verification evidence in one binary Mastra score.

## Structure

- [index.ts](index.ts) Export the acceptance scoring factory and its contracts.
- [inputs.schema.ts](inputs.schema.ts) Validate inputs for acceptance scoring.
- [outputs.schema.ts](outputs.schema.ts) Validate outputs from acceptance scoring.
- [step.ts](step.ts) Define the Mastra step to score completion, changed files and verification together.

## Expectations

Require all three booleans. Passing a check without modifying any editable file does not earn acceptance.

## Example

`{ "completed": true, "changed": false, "passed": true }` produces `{ "acceptance": 0 }`.
