# Report calculations

## Purpose

Produce shared insight rows, grouped signals and time series for HTML and machine-readable reports.

## Structure

[Source map](src/README.md) · [public API](src/index.ts) · [role definitions](src/views.ts) · [browser](../dashboard/src/browser/README.md).

## Expectations

Keep calculations independent of the DOM. Preserve supporting IDs, denominators and missing-data reasons. Share the same interpretation across CSV, JSON and UI.

## Example

Test a filtered selection through both `insights` and `roleQuery`. Confirm each drill-down references only the intended commits.

**Check from root** · `pnpm exec vitest run packages/reporting`
