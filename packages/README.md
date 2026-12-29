# Workspace libraries

## Purpose

Hold the domain contracts and focused implementations shared by the CLI, the replay runtime and the browser dashboard. Each package has one responsibility and a public `@commit-fit/*` entry point.

## Structure

| Package                              | Contents and responsibility                                                                                                |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| [domain](domain/README.md)           | Zod schemas, named types and defaults for everything exchanged between packages, including the structural pattern catalog. |
| [git](git/README.md)                 | Local Git history and diff reads, and controlled title-only rewriting.                                                     |
| [analysis](analysis/README.md)       | Classified changes, complexity and structural patterns (Babel and tree-sitter), contributor signals, impact and health.    |
| [reporting](reporting/README.md)     | Insight rows, grouped signals, grades, outcomes and time series for HTML and machine-readable reports.                     |
| [dashboard](dashboard/README.md)     | The self-contained HTML report for one repository or a portfolio, opened from a local file.                                |
| [i18n](i18n/README.md)               | Offline message, count and date formatting for the CLI and dashboard.                                                      |
| [ai](ai/README.md)                   | The structured patch reviewer and model providers built on the AI SDK.                                                     |
| [composition](composition/README.md) | A validated language for composing native steps and earlier workflows into Mastra graphs.                                  |
| [replay](replay/README.md)           | Controlled agent trials that compare baseline and candidate instructions on the same historical task.                      |
| [AGENTS.md](AGENTS.md)               | Test rules for libraries: package boundaries, isolated functions and named Playwright scenarios for the dashboard.         |

Arrows point from a package to the packages that import it. Dashboard and replay also import domain directly. The [CLI](../apps/README.md) wires everything together and imports every package except composition, which it reaches through replay.

```mermaid
flowchart LR
  D[domain] --> G[git]
  D --> A[analysis]
  D --> R[reporting]
  D --> AI[ai]
  I[i18n] --> R
  R --> B[dashboard]
  I --> B
  A --> P[replay]
  AI --> P
  C[composition] --> P
```

## Expectations

Use public `@commit-fit/*` exports. Keep each package within the [dependency graph](../scripts/architecture.test.ts). Define a named type where its data is owned and import it elsewhere. Link new package guides here.

## Example

For a health check, define the validated observation in domain, measure it in analysis and verify the displayed evidence in the dashboard.

**Check from root** · `pnpm exec vitest run scripts/architecture.test.ts`
