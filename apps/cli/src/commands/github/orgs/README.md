# GitHub orgs

## Purpose

Register `github orgs`, which lists the organization memberships of the active account.

## Structure

[Registration](command.ts) → [session client](../session.ts) · [barrel](index.ts) · [presenter](../../../presentation.ts) · [output](../../../output.ts)

## Expectations

Write the memberships in one call, one per line. Print nothing when they cannot be listed.

## Example

Memberships `a` and `b` are written once as `a\nb`.

**Check from root** · `pnpm exec vitest run apps/cli/src/commands/github/orgs`
