# Compare the reference

## Purpose

Score exact agreement with the historical solution using only the proposed edits and a bound comparator.

## Structure

- [index.ts](index.ts) Export the reference comparison factory and its contracts.
- [inputs.schema.ts](inputs.schema.ts) Validate inputs for reference comparison.
- [outputs.schema.ts](outputs.schema.ts) Validate outputs from reference comparison.
- [step.ts](step.ts) Define the Mastra step to compare edited files with historical results.

## Expectations

Keep the reference in the comparator closure. Emit a fraction in the inclusive interval from zero to one.

## Example

If one of two editable paths matches, the output is `{ "referenceMatch": 0.5 }`.
