# Replay orchestration

## Purpose

Reconstruct local PR snapshots, execute paired trials, enforce acceptance and summarize comparable outcomes.

## Structure

[manifest](manifest.ts) prepares Git snapshots. [replay](replay.ts) orders trials. [Mastra](mastra/README.md) runs each variant. [acceptance](acceptance.ts) and [evaluation](evaluate.ts) verify results.

## Expectations

Validate every task before inference. Alternate which variant runs first. Revalidate editable paths before writing and release the runtime in `finally`.

## Example

Add a disallowed check to a later task. Assert zero model calls on earlier tasks. Test failures as well as successful pairs.

**Check from root** · `pnpm exec vitest run packages/replay/src/replay.test.ts packages/replay/src/evaluate.test.ts`
