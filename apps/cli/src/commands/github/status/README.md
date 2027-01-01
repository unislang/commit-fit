# GitHub status

## Purpose

Register `github status`, which prints the login of the active GitHub account.

## Structure

[Registration](command.ts) → [session client](../session.ts) · [barrel](index.ts) · [output](../../../output.ts)

## Expectations

Write exactly one line to stdout. Print nothing when the account lookup fails and let the error reach the entry point.

## Example

With the account `octo` signed in, `github status` writes `octo` once.

**Check from root** · `pnpm exec vitest run apps/cli/src/commands/github/status`
