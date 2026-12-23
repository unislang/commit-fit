# Workspace libraries

## Purpose

Find the domain contracts and focused implementations shared by the CLI, replay runtime and browser.

## Structure

| Change                        | Start here                                                          |
| ----------------------------- | ------------------------------------------------------------------- |
| Data contracts                | [domain](domain/README.md)                                          |
| Read commits and measure them | [git](git/README.md) → [analysis](analysis/README.md)               |
| Turn results into views       | [reporting](reporting/README.md) → [dashboard](dashboard/README.md) |
| Format translated messages    | [i18n](i18n/README.md)                                              |
| Review a patch                | [ai](ai/README.md)                                                  |
| Run an experiment             | [composition](composition/README.md) · [replay](replay/README.md)   |

## Expectations

Use public `@commit-fit/*` exports. Keep each package within the [dependency graph](../scripts/architecture.test.ts). Link new package guides here.

## Example

For a health check, define the validated observation in domain, measure in analysis and verify the displayed evidence in dashboard.

**Check from root** · `pnpm exec vitest run scripts/architecture.test.ts`
