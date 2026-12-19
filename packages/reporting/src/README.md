# Signals and trajectories

## Purpose

Group changes for role-based views, compute entropy and coupling and expose quality changes over time.

## Structure

- [diagnostics.ts](diagnostics.ts) turns commit evidence, external measurements and replay observations into review signals and follow-up checks.
- [query.ts](query.ts) Build complete exports or request specific role panels. The browser reuses one selection and shares its indexes across consecutive views.
- [change-outcomes.ts](change-outcomes.ts) Measure first-parent re-edits, located findings, complexity and artifact shares.
- [outcome-metrics.ts](outcome-metrics.ts) Compare direction-aware measurements with robust historical reference bands.
- [replay-outcomes.ts](replay-outcomes.ts) Account for every attempt and guard cost comparisons against lost acceptance.
- [file-scope.ts](file-scope.ts) selects matching paths and recomputes line totals, complexity and located findings without modifying the source revision.
- [exports.ts](exports.ts) generates UTF-8 CSV tables for review decisions and per-path evidence. Missing values remain blank.
- [index.ts](index.ts) Build role-specific insight data shared by exports and the interactive dashboard.
- [quality.ts](quality.ts) Aggregate chronological quality observations into calendar periods and moving averages.
- [review-history.ts](review-history.ts) Rank first-parent evidence, keep fork histories separate and identify measured function reductions.
- [signals.ts](signals.ts) Detect dispersed changes, frequently co-edited files and concentrated churn.
- [summary.ts](summary.ts) Compute counts for filtered dashboard selections and limit portfolio exports to repository summaries.
- [views.ts](views.ts) Define the default role views and human-readable panel labels.

## Expectations

Use consistent UTC intervals. Keep missing coverage visible, bound the cost of pair analysis and record skipped changes. A correlation or a hotspot is a review cue.

Call `roleQuery(report)` once per immutable report and reuse its reader for role switches. A change to project, language, row membership, order or object identity replaces the cached selection. Inventory, entropy and co-change analysis are independent. Use `insights(report)` for a complete export. Treat returned arrays as read-only.

## Example

`qualitySeries(commits, "Corrective changes", 3, 7)` groups changes by month and calculates averages over consecutive three-month windows.

`roleQuery(report)(report.commits, view, { project: "apps/web", language: "TypeScript" })` restricts both selected paths and parent comparisons. `budgetSkipped` counts older co-change batches outside the configured pair budget.
