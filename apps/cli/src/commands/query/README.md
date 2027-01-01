# Query command

## Purpose

Register `query [text]`, which searches the commit records, authors, paths and review findings of a saved report.

## Structure

[Registration](command.ts) → [report store](../../report-store.ts) · [barrel](index.ts) · [presenter](../../presentation.ts) · [output](../../output.ts)

## Expectations

Read only the saved report. Never rescan or contact a provider. With `--json`, write the matching records alone so the output stays parseable.

## Example

`query --priorities` inspects the saved findings. `query widget --json` emits the matching commit records as one JSON document.

**Check from root** · `pnpm exec vitest run apps/cli/src/commands/query`
