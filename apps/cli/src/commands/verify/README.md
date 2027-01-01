# Verify command

## Purpose

Register `verify`, which checks the overview figures of a saved report against the repository's Git history.

## Structure

[Registration](command.ts) → [reconciliation](../../reconcile.ts) · [barrel](index.ts) · [report store](../../report-store.ts) · [presenter](../../presentation.ts)

## Expectations

Compare commits, authors, files, lines and the monthly, folder and author counts. Print each difference and set exit code 2 when any is found. Leave the report unchanged.

## Example

A report whose commit count differs from Git prints that difference and exits with code 2. A matching report prints a confirmation and leaves the exit code unset.

**Check from root** · `pnpm exec vitest run apps/cli/src/commands/verify`
