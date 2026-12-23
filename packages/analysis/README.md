# Repository analysis

## Purpose

Turn Git records and optional review evidence into classified changes, historical inventory, contributor signals and health checks.

## Structure

[Source map](src/README.md) · [exports](src/index.ts) · [analysis policy](../domain/src/settings.ts) · [scan caller](../../apps/cli/src/scan-history.ts).

## Expectations

Keep measurements deterministic and inputs immutable. Represent unavailable evidence explicitly. Git and credential handling belong to adapters.

## Example

Add a rule with a positive case, a look-alike and a skipped source. Trace the finding into the [review queue](../reporting/src/review-history.ts).

**Check from root** · `pnpm exec vitest run packages/analysis`
