# Command registration

## Purpose

Bind user arguments to typed services using Commander.

## Structure

[Scan](scan.ts) · [portfolio and GitHub](portfolio.ts) · [query](query.ts) · [change impact](impact.ts) · [rewrite](rewrite.ts) · [replay](replay.ts). Register handlers in [index.ts](../index.ts).

## Expectations

Parse options with Commander. Resolve settings through [paths](../options.ts). Delegate execution to the service and leave JSON output free of progress messages.

Keep impact functions and their tests within 35 lines, excluding comments. Use `CoverageStatus` from `@commit-fit/analysis` for coverage decisions. Build output with template literals and join lists of fields in [impact-view.ts](../impact-view.ts).

## Example

For a new count flag, test a valid count and a rejected zero using `parseAsync`. Check the resulting service arguments.

**Check from root** · `pnpm exec vitest run apps/cli/src/commands`
