# Shared dashboard state

## Purpose

Define reusable presentation state independent of browser controls.

## Structure

[commit-window.ts](commit-window.ts) computes half-open intervals, insertion direction and eviction for the [change log](../change-log.ts).

## Expectations

Keep the transition pure. Preserve at most one adjacent page. Reject invalid navigation and avoid importing application code.

## Example

With a page size of 50, moving from offset 0 to 50 retains rows 0–99 when present. Test the last short page too.

**Check from root** · `pnpm exec vitest run packages/dashboard/src/browser/shared`
