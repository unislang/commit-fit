# Scan command

## Purpose

Register `scan`, which analyzes the commits reachable from HEAD in one local repository and builds the offline dashboard.

## Structure

[Registration](command.ts) → [repository scan](../../repository-scan.ts) · [barrel](index.ts) · [paths](../../options.ts)

## Expectations

Keep the command a thin binding. Validate `--limit` as a positive integer here and pass every other option to the service unchanged. A local scan needs no login.

## Example

`scan --limit 0` is rejected by Commander before the service runs. `scan --limit 10` passes `{ limit: 10 }` to `runScan` once.

**Check from root** · `pnpm exec vitest run apps/cli/src/commands/scan`
