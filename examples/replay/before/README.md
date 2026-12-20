# Baseline fixture

## Purpose

Supply the common instructions for the clamp exercise.

## Structure

[AGENTS.md](AGENTS.md) is the first entry in both guidance lists of [experiment.json](../experiment.json). Only explicitly listed files become prompts.

## Expectations

Treat the file as experiment data. An edit changes both trials. Keep candidate-only advice in [after](../after/README.md).

## Example

When comparing a new numeric hint, leave this file fixed and compare the baseline guidance hash with the previous run.

**Check from root** · `pnpm exec vitest run packages/replay/src/manifest.test.ts`
