# Schema definitions and metrics

## Purpose

Centralize configuration, report shapes, grouping and search semantics.

## Structure

- [paired.ts](paired.ts) Reconstruct adjacent baseline and candidate rounds with identical measured path sets. Missing observations never count as savings.

- [activity.ts](activity.ts) Measure repository recency against a fixed report generation time.
- [automation.ts](automation.ts) Describe tracked automation paths and optional secret freshness comparisons.
- [discovery.ts](discovery.ts) Validate host-bound GitHub inventories and repository identity fields.
- [health.ts](health.ts) Define diagnostic observations, policy rules and versioned health checkpoints.
- [index.ts](index.ts) Expose common schemas, report types, defaults and metric helpers.
- [inventory.schema.ts](inventory.schema.ts) Define project inventory records and configurable language and tooling discovery rules.
- [metrics.ts](metrics.ts) Share search and grouping semantics between CLI queries and browser charts.
- [portfolio.ts](portfolio.ts) Define versioned multi-repository coverage, failure and summary records.
- [report.ts](report.ts) Describe commit evidence, measurements and persisted repository reports.
- [reporting.schema.ts](reporting.schema.ts) Validate report views, panels and analysis settings used in the browser.
- [sbom.ts](sbom.ts) Validate normalized software inventory and dependency relationship summaries.
- [settings.ts](settings.ts) Validate configuration, apply workspace defaults and define model connection presets.

## Expectations

Use positive batch sizes and ordered range limits. Keep nullable or absent measurements distinct from zero. Update both schema tests and consumers when fields change.

## Example

`bucket(6, [0, 1, 5, 10])` yields `6–10`. CLI and dashboard use the same interval semantics.
