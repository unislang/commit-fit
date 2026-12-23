# Standalone dashboard

## Purpose

Build a self-contained repository or portfolio report that can open from a local file.

## Structure

[Browser](src/browser/README.md) → [asset build](scripts/README.md) → [HTML embedding](src/README.md). Check [reporting](../reporting/README.md) first for incorrect numbers.

## Expectations

Support local files without network access. Preserve keyboard access, reduced motion and matching chart/table values. Never edit generated HTML by hand.

## Example

For a filter change, compare a chart value, its data row and the linked commits. Run [browser checks](../../docs/development.md#playwright-dashboard-checks).

**Check from root** · `pnpm test:playwright`
