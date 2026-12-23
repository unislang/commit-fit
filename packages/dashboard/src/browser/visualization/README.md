# Overview charts

## Purpose

Keep chart bindings independent of application routing.

## Structure

[Overview](overview.ts) binds [metric cards](metrics.ts) and [chart options](overview-options.ts). It connects [selection totals](../../../../reporting/src/summary.ts), [diff series](../diff-timeline.ts) and [data tables](../chart-table.ts).

## Expectations

[Visible timeline counts](../diff-summary.ts) follow the slider. Use [drill-down tests](../drilldowns.e2e.test.ts) for metric links and chart resizing. Reuse chart instances. Keep plots and tables on the same slice. Route clicks through callbacks. Never rely on color alone.

## Example

Filter by a file-count bar, then compare its total with the linked commits. Check keyboard equivalents in [binding tests](../report.bindings.e2e.test.ts).

**Check from root** · `pnpm test:playwright:bindings`
