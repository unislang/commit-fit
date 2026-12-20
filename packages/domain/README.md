# Shared domain contracts

## Purpose

Define the data exchanged by analysis, replay, CLI reports and browser views.

## Structure

[Contracts](src/README.md) · [public exports](src/index.ts) · [package metadata](package.json).

## Expectations

Keep this package free of I/O and workspace dependencies. Check both producers and readers before changing a Zod schema. Provide defaults or a migration for old reports.

## Example

Add an optional measurement, parse a legacy report without it, then verify zero survives a round trip.

**Check from root** · `pnpm exec vitest run packages/domain`
