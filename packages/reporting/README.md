# Report calculations

## Purpose

Produce shared insight rows, grouped signals and time series for HTML and machine-readable reports.

## Structure

- [Package manifest](package.json) defines dependencies and build targets.
- [src/](src/README.md) Group changes for role-based views, compute entropy and coupling and expose quality changes over time.

## Expectations

Keep report calculations independent of DOM and transport state. Carry supporting commit IDs through aggregation so users can inspect the evidence.

## Example

`insights(report, selected)` computes the panels for a filtered selection while preserving the wider repository context.
