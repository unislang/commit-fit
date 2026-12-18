# Replay scorers

## Purpose

Measure acceptance and reference agreement as separate Mastra evaluation scores.

## Structure

- [replay.ts](replay.ts) Define Mastra scorers for task acceptance and the fraction of exact reference matches.

## Expectations

Acceptance requires completion, a real change and successful verification. Exact reference agreement is the fraction of editable files matching the historical solution.

## Example

Two matching files out of three yield a reference score of 2/3. A separate approved acceptance command may still pass the proposed solution.
