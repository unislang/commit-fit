# Signals and trajectories

## Purpose

Group changes for role-based views, compute entropy and coupling and expose quality changes over time.

## Structure

- [index.ts](index.ts) Build role-specific insight data shared by exports and the interactive dashboard.
- [quality.ts](quality.ts) Aggregate chronological quality observations into calendar periods and moving averages.
- [review-history.ts](review-history.ts) Rank first-parent evidence, keep fork histories separate and identify measured function reductions.
- [signals.ts](signals.ts) Detect dispersed changes, frequently co-edited files and concentrated churn.
- [summary.ts](summary.ts) Compute counts for filtered dashboard selections and limit portfolio exports to repository summaries.
- [views.ts](views.ts) Define the default role views and human-readable panel labels.

## Expectations

Use consistent UTC intervals. Keep missing coverage visible, bound the cost of pair analysis and record skipped changes. A correlation or a hotspot is a review cue.

## Example

`qualitySeries(commits, "Corrective changes", 3, 7)` groups changes by month and calculates averages over consecutive three-month windows.
