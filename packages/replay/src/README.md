# Replay orchestration

## Purpose

Reconstruct local PR snapshots, execute paired trials, enforce acceptance and summarize comparable outcomes.

## Structure

- [mastra/](mastra/README.md) Manage the Mastra runtime, agents, trial tools, evaluators and workflow composition.
- [acceptance.ts](acceptance.ts) Run a reviewed acceptance command against an isolated trial snapshot.
- [evaluate.ts](evaluate.ts) Compare the cost and complexity of accepted task implementations.
- [index.ts](index.ts) Expose the PR replay runner and its public contracts.
- [manifest.ts](manifest.ts) Validate task manifests and reconstruct allowed Git snapshots for PR replay.
- [replay.ts](replay.ts) Run paired guidance experiments and publish comparable trial measurements.

## Expectations

Pin revisions, separate reference data from the agent and restrict edits to allowed paths. The Docker runner validates paths again before writing. Preserve the original Git checkout.

## Example

`compare(baseline, candidate)` computes a saving only for accepted pairs with compatible measurements. `summarize(pairs)` calculates medians and sample counts.
