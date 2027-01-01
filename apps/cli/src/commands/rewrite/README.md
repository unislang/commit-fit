# Rewrite command

## Purpose

Register `rewrite`, which previews planned commit titles or writes them to a separate local branch.

## Structure

[Registration](command.ts) → `@commit-fit/git` · [barrel](index.ts) · [report store](../../report-store.ts) · [presenter](../../presentation.ts)

## Expectations

A rewrite without `--branch` is a preview and writes nothing. Save `mapping.json` only for a requested branch. Never modify the current branch.

## Example

`rewrite` prints each title change and a preview notice. `rewrite --branch ready` also creates `refs/heads/ready` and saves the ID mapping.

**Check from root** · `pnpm exec vitest run apps/cli/src/commands/rewrite`
