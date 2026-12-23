# CLI packaging

## Purpose

Assemble an executable ESM entry point and copy the standalone dashboard template.

## Structure

[build.ts](build.ts) → `apps/cli/dist` → `dist/package` → [installation test](../../../scripts/distribution.test.ts).

## Expectations

Keep the release file list explicit. Preserve executable permissions, LICENSE, vendor notices and the dashboard. Keep Mastra and model SDKs external and optional.

## Example

After updating a dependency, inspect the packed archive and verify a fresh offline scan in the [distribution test](../../../scripts/distribution.test.ts).

**Check from root** · `pnpm package:cli`
