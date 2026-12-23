# Dashboard interactions

## Purpose

Keep routes and the current history selection consistent across dashboard features.

## Structure

[routing.ts](routing.ts) maps URL fragments to pages and personas. [selection.ts](selection.ts) coordinates searches, filters and drill-down. [main](../main.ts) wires both.

## Expectations

Capture inputs before asynchronous filtering. Invalidate stale queries on the next change. Preserve the same controls, selected values and focus as the filter layout changes. Keep application state out of lower UI layers.

## Example

Change roles during a search. Confirm the search survives and a late result cannot replace the current view.

**Check from root** · `pnpm exec vitest run packages/dashboard/src/browser/application`
