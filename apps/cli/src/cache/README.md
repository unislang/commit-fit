# Local scan state

## Purpose

Keep repeatable measurements, model results, Git objects and request deadlines separate from published reports. The CLI opens local storage only for configured features.

## Structure

[SQLite transactions](database.ts) · [results and keys](results.ts) · [clone leases](clone.ts) · [shared deadlines](quota.ts).

## Expectations

Keep state outside reports. Exclude tokens and raw prompts. Invalidate analysis and review keys independently. Rebuild history-wide findings only from reachable commits.

## Example

Change one commit in a cached scan. Compare the resulting report with a fresh scan and check the reuse counters. [Recovery procedures](../../../../docs/cache.md).

**Check from root** · `pnpm exec vitest run apps/cli/src/cache apps/cli/src/scan-history.integration.test.ts`
