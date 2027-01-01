# GitHub discover

## Purpose

Register `github discover`, which saves the inventory of visible repositories without downloading source.

## Structure

[Registration](command.ts) → [session discovery](../session.ts) · [barrel](index.ts)

## Expectations

Inventory the configured organizations unless `--org` names others. Leave saving, printing the path and the failing exit code for unlisted organizations to the session.

## Example

`github discover --org a b` calls discovery once with `['a', 'b']`. Without `--org` the owners are left undefined and the session applies `github.organizations`.

**Check from root** · `pnpm exec vitest run apps/cli/src/commands/github/discover`
