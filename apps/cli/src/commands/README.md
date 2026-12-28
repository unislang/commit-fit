# Command registration

## Purpose

Bind user arguments to typed services using Commander.

## Structure

[Scan](scan.ts) · [portfolio and GitHub](portfolio.ts) · [query](query.ts) · [change impact](impact.ts) · [rewrite](rewrite.ts) · [replay](replay.ts) · [verify](verify.ts). Register handlers in [index.ts](../index.ts).

## Expectations

Parse options with Commander. Resolve settings through [paths](../options.ts). Delegate execution to the service and leave JSON output free of progress messages.

Keep impact functions and their tests within 35 lines, excluding comments. Use `CoverageStatus` from `@commit-fit/analysis` for coverage decisions. Use the [presenter](../presentation.ts) for counts, rates, transitions and rows. Keep graph syntax in [impact-view.ts](../impact-view.ts). Write results through [output](../output.ts) and send diagnostics to [ILogger](../logger.ts) on stderr.

## Example

For a new count flag, test a valid count and a rejected zero using `parseAsync`. Check the resulting service arguments.

**Check from root** · `pnpm exec vitest run apps/cli/src/commands`
