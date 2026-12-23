# Candidate fixture

## Purpose

Isolate candidate instructions for the clamp exercise.

## Structure

[llm.txt](llm.txt) limits edits. [SKILL.md](SKILL.md) lists numeric cases. [experiment.json](../experiment.json) appends them after the shared baseline.

## Expectations

Treat these as prompt text. Repository-wide guidance belongs in the [root llm.txt](../../../llm.txt). Keep the model, tasks and checks fixed.

## Example

Change one hint, confirm the candidate hash changes, then compare passing pairs and failure counts.

**Check from root** · `pnpm exec vitest run packages/replay/src/replay.test.ts`
