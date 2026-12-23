# Applications

## Purpose

Locate the executable entry points that turn workspace libraries into user-facing commands.

## Structure

[CLI](cli/README.md) → [Commander handlers](cli/src/commands/README.md) → [application services](cli/src/README.md) → [libraries](../packages/README.md).

## Expectations

Keep terminal output and process exit codes in the application. Move reusable parsing, calculations and schemas into the owning library.

## Example

A new scan flag starts in the command handler. Trace its value through the application service and exercise the compiled CLI.

**Check from root** · `pnpm exec vitest run apps/cli/src/index.test.ts`
