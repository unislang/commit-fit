# Dashboard packaging

## Purpose

Combine compiled browser code, styles and the HTML template into the report asset.

## Structure

[build.ts](build.ts) bundles the [worker](../src/browser/role-entry.ts) and [app](../src/browser/main.ts), inserts CSS and credits, then emits the offline template.

## Expectations

Preserve the report placeholder, escape license text and reject script terminators. The CLI packager consumes both HTML and notices.

## Example

When changing an asset, simulate a malformed template in [build tests](build.test.ts) and verify `pnpm package:cli` still installs offline.

**Check from root** · `pnpm exec vitest run packages/dashboard/scripts/build.test.ts`
