# Signals and trajectories

## Purpose

Group changes for role-based views, compute entropy and coupling and expose quality changes over time.

## Structure

| Change                                                   | Start here                                                                                                                                                                |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Panel membership                                         | [views](views.ts) · [query](query.ts) · [panel projections](query-panels.ts) · [exports](index.ts)                                                                        |
| Paths and totals                                         | [scope](file-scope.ts) · [signals](signals.ts) · [summary](summary.ts) · [sums](sum.ts) · [CSV](exports.ts)                                                               |
| [Contributor comparisons](../../../docs/contributors.md) | [observations](contributor-evidence.ts) · [eligibility and ordering](contributor-comparison.ts)                                                                           |
| Repository grading                                       | [Windows and grades](grade.ts) · [Eligibility and outcomes](grade-evidence.ts) · [Rubric](../../../docs/repository-grade.md)                                              |
| Review and time                                          | [history](review-history.ts) · [follow-ups](review-history-followups.ts) · [quality](quality.ts) · [diagnostics](diagnostics.ts) · [commit times](commit-time.ts)         |
| Codebase over time                                       | [replay of file size and complexity](codebase.ts) · [per-concern amounts](concern-measures.ts) · [concern totals per period](concerns.ts) · [headline signals](vitals.ts) |
| Reference bands                                          | [metrics](outcome-metrics.ts) · [changes](change-outcomes.ts) · [trials](replay-outcomes.ts)                                                                              |

## Expectations

Keep selection and evidence independent of display text. [Localized messages](../../i18n/README.md) supply captions and comparison guidance only.

Reuse `roleQuery(report)` per immutable report. Preserve UTC periods, first-parent comparisons, skipped pair counts and evidence IDs. Separate direct file findings from shared commits.

## Example

Filter to one project and language. Verify parent comparisons use the same scope and a missing month interrupts the rolling mean.

**Check from root** · `pnpm exec vitest run packages/reporting/src/query.test.ts packages/reporting/src/quality.test.ts`
