# Replay scorers

## Purpose

Measure acceptance and reference agreement as separate Mastra evaluation scores.

## Structure

[replay.ts](replay.ts) defines the scorers used by [reference comparison](../workflows/pr-replay/steps/compare-reference/README.md) and [acceptance](../workflows/pr-replay/steps/score-acceptance/README.md).

## Expectations

Keep exact file agreement separate from binary acceptance. Passing requires completion, an actual edit and successful verification.

## Example

Two matches among three editable files score 2/3. A different implementation may still pass a behavior check.

**Check from root** · `pnpm exec vitest run packages/replay/src/mastra/scorers/replay.test.ts`
