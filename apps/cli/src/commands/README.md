# Command registration

## Purpose

Bind user arguments to typed services using Commander.

## Structure

[Scan](scan.ts) · [portfolio and GitHub](portfolio.ts) · [query](query.ts) · [change impact](impact.ts) · [rewrite](rewrite.ts) · [replay](replay.ts). Register handlers in [index.ts](../index.ts).

## Expectations

Parse options with Commander. Resolve settings through [paths](../options.ts). Delegate execution to the service and leave JSON output free of progress messages.

## Example

For a new count flag, test a valid count and a rejected zero using `parseAsync`. Check the resulting service arguments.

**Check from root** · `pnpm exec vitest run apps/cli/src/commands`
