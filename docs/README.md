# Engineering guides

## Purpose

Hold the user and engineering guides: one authoritative page per feature, command or process. READMEs beside the code explain how a folder is built; these guides explain what a feature does and how to use it. Choose the guide that answers the current question.

## Structure

| Change                                | Start here                                                                                                                                  |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Install or export                     | [Local CLI](cli.md) · [Distribution](distribution.md)                                                                                       |
| Configure inputs                      | [Settings and local AI](configuration.md) · [Cache](cache.md)                                                                               |
| Compare author practices and outcomes | [Contributors](contributors.md)                                                                                                             |
| Trace dependents and test evidence    | [Change impact](change-impact.md)                                                                                                           |
| Interpret the overall grade           | [Repository grade](repository-grade.md)                                                                                                     |
| Understand a finding                  | [Review priorities](review-priorities.md) · [Changes](changes.md) · [Health](repository-health.md)                                          |
| Explain a trend                       | [Dashboard](dashboard.md) · [UX audit](dashboard-audit.md) · [Evidence](evidence.md) · [Change outcomes](change-outcomes.md)                |
| Scan multiple repositories            | [Portfolios](portfolios.md) · [GitHub transport](github-and-local-review.md)                                                                |
| Change an agent                       | [Replay](replay.md) · [Workflow composition](composition.md)                                                                                |
| Contribute                            | [Agent guide](../llm.txt) · [Development](development.md) · [Quality gates](quality-gates.md) · [Engineering review](engineering-review.md) |

## Expectations

Keep one authoritative explanation per feature. Link it from the owning README. Distinguish current behavior from proposed work and historical measurements.

## Example

For a new option, verify `--help` against the built CLI and update the [configuration example](../examples/commit-fit.config.json).

**Check from root** · `pnpm test:docs`
