# GitHub repos

## Purpose

Register `github repos`, which lists the repositories available to the active account.

## Structure

[Registration](command.ts) → [session client and connection](../session.ts) · [barrel](index.ts) · [presenter](../../../presentation.ts) · [output](../../../output.ts)

## Expectations

Filter by the owners given with `--org`. Fall back to `github.organizations` from the connection. Write the names in one call, one per line.

## Example

`github repos --org a b` asks the client for `['a', 'b']` and never reads the configured owners.

**Check from root** · `pnpm exec vitest run apps/cli/src/commands/github/repos`
