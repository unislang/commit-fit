# Replay command

## Purpose

Register `replay <manifest>`, which compares historical PR tasks under two guidance sets in isolated trials.

## Structure

[Registration](command.ts) → `@commit-fit/replay` · [barrel](index.ts) · [review profiles](../../config.ts) · [report store](../../report-store.ts) · [end-to-end suite](command.e2e.test.ts)

## Expectations

Load the replay package only when the command runs. Keep remote inference and Docker opt-in through `--allow-remote` and `--allow-docker`. Set exit code 2 when a trial misses acceptance. Run the end-to-end suite with `pnpm test:replay`.

## Example

A manifest whose trials all reach acceptance 1 saves the replay report and leaves the exit code unset. [Replay guide](../../../../../docs/replay.md).

**Check from root** · `pnpm exec vitest run apps/cli/src/commands/replay`
