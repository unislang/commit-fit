# Implement the task

## Purpose

Run a single agent session with the selected guidance and collect its edits and telemetry.

## Structure

- [index.ts](index.ts) Export the agent implementation factory and its contracts.
- [inputs.schema.ts](inputs.schema.ts) Validate inputs for agent implementation.
- [outputs.schema.ts](outputs.schema.ts) Validate outputs from agent implementation.
- [step.ts](step.ts) Define the Mastra step to implement one task under the selected instructions.

## Expectations

The input chooses a variant. Supply the task, base files, guidance and budget through the factory. Clone the file map before allowing edits.

## Example

`{ "variant": "candidate" }` runs the candidate guidance on a fresh copy of the base.
