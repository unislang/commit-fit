# Verify the implementation

## Purpose

Check proposed edits against the approved acceptance command or the exact-match fallback.

## Structure

- [index.ts](index.ts) Export the implementation verification factory and its contracts.
- [inputs.schema.ts](inputs.schema.ts) Validate inputs for implementation verification.
- [outputs.schema.ts](outputs.schema.ts) Validate outputs from implementation verification.
- [step.ts](step.ts) Define the Mastra step to verify a proposed implementation.

## Expectations

Return a boolean outcome. A container failure is an execution error and should propagate to the caller.

## Example

Without an acceptance command, a reference score of 1 yields `{ "passed": true }`.
