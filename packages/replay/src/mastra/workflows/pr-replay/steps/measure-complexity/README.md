# Measure complexity

## Purpose

Evaluate the complexity of the proposed edits through an injected measurement callback.

## Structure

- [index.ts](index.ts) Export the complexity measurement factory and its contracts.
- [inputs.schema.ts](inputs.schema.ts) Validate inputs for complexity measurement.
- [outputs.schema.ts](outputs.schema.ts) Validate outputs from complexity measurement.
- [step.ts](step.ts) Define the Mastra step to measure the candidate’s cyclomatic complexity.

## Expectations

Return measured paths and preserve nulls for unavailable metrics. The paired evaluator checks path compatibility before calculating savings.

## Example

A change from 7 to 4 yields `complexityDelta` of `-3`. A skipped file contributes no measurement.
