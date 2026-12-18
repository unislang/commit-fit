# PR replay workflow

## Purpose

Wire a guidance variant through implementation, comparison, verification, scoring and complexity measurement.

## Structure

- [steps/](steps/README.md) Keep each reusable unit responsible for one action with explicit input and output contracts.
- [changes.ts](changes.ts) Apply an agent edit set to a fresh copy of the task snapshot.
- [trial.schema.ts](trial.schema.ts) Define the validated metrics passed from a replay workflow to paired evaluation.
- [workflow.ts](workflow.ts) Compose single-purpose implementation, verification and measurement workflows.

## Expectations

The agent receives the base snapshot and task. The evaluator holds the reference. Validate each edit before reconstructing a fresh candidate for a downstream operation.

## Example

Run the same registered workflow with `{ "variant": "baseline" }` and `{ "variant": "candidate" }` and compare the two validated results.
