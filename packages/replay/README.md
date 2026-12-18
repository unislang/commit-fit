# PR replay experiments

## Purpose

Compare baseline and candidate instruction sets on the same historical task using controlled agent trials.

## Structure

- [Package manifest](package.json) defines dependencies and build targets.
- [src/](src/README.md) Reconstruct local PR snapshots, execute paired trials, enforce acceptance and summarize comparable outcomes.

## Expectations

Use trusted manifest files. Check acceptance before comparing cost and retain unknown usage as unavailable. Explicit Docker authorization is required for configured execution checks.

## Example

Start with the [experiment template](../../examples/replay/README.md). Use one task and fixed model settings while adjusting the guidance.
