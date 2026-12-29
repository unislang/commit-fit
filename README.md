# Commit Fit

**See how your codebase got the way it is, one commit at a time.**

Commit Fit reads your Git history on your own machine and turns it into a single offline dashboard: where complexity grew, which changes deserve a second look, and how every trend traces back to a commit, a file and a line range.

[**Live demo: this repository, scanned by itself →**](https://unislang.github.io/commit-fit/)

[![Commit Fit repository overview](examples/dashboard-overview.png)](https://unislang.github.io/commit-fit/)

## Why Commit Fit

- **Local first.** Scans run offline against committed history. No account, no upload, no source code leaves the machine. AI review is optional and can use a local model.
- **Numbers you can check.** `commit-fit verify` recomputes the dashboard's totals from Git and reports any difference. This repository's own dashboard is scanned and verified on every merge before it is published.
- **Code health, not just activity.** Structural patterns, cyclomatic complexity and review signals are measured for every change, so a trend points to the code that caused it.
- **One file to share.** The dashboard is a standalone HTML file with JSON and CSV exports beside it. It works without a server.

## What you get

| Capability                    | What it answers                                                                                                                                           |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Repository grade**          | An A–F grade with its evidence and confidence. Is the codebase getting better or worse? [Rubric](docs/repository-grade.md)                                |
| **Review queue**              | Which recent changes most deserve a reviewer's time, ranked by priority. [Review priorities](docs/review-priorities.md)                                   |
| **Structural patterns**       | Long methods, long parameter lists, nested loops and conditionals, large switches, else-if cascades and missing documentation. [Changes](docs/changes.md) |
| **Activity map and timeline** | Where change concentrates by folder, author or month, and how it moves over time. [Dashboard](docs/dashboard.md)                                          |
| **Change impact**             | Which packages and tests a change reaches. [Change impact](docs/change-impact.md)                                                                         |
| **Health checks**             | CI, dependency and repository hygiene signals. [Health](docs/repository-health.md)                                                                        |
| **Team and portfolio views**  | Practices and outcomes across contributors, projects and many repositories. [Contributors](docs/contributors.md) · [Portfolios](docs/portfolios.md)       |

**Languages:** JavaScript, TypeScript, JSX and TSX are parsed with Babel. Python and Go are parsed with [tree-sitter](https://tree-sitter.github.io/). Patterns are defined once in a language-neutral form, so a new grammar brings every pattern with it.

```mermaid
flowchart LR
  G[Git history] --> A[Analyze each change]
  A --> R[Rank findings]
  R --> V[Offline dashboard]
  R --> E[JSON and CSV exports]
  G --> C[verify against Git]
  V --> C
```

## Quick start

Use Git and Node.js 22.13+. Download and unzip **commit-fit** from a successful [main build](https://github.com/unislang/commit-fit/actions/workflows/ci.yml). Run from the download directory.

```sh
npm install --global --offline --omit=optional ./commit-fit-1.0.0.tgz
commit-fit --repo ../my-project scan --limit 100
commit-fit --repo ../my-project verify
commit-fit query --priorities
```

Open `.commit-fit/index.html`. Use a different `--out` for each repository and reuse it for queries. Reports contain author names and emails from your history, so share them only where that history is already visible.

## Choose a task

| Goal                                       | Start here                                                                                           |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| Follow a trend or inspect a large commit   | [Dashboard](docs/dashboard.md) · [Change log](docs/changes.md)                                       |
| Trace a change across packages and tests   | [Change impact](docs/change-impact.md)                                                               |
| Understand the repository grade            | [A–F rubric and evidence](docs/repository-grade.md)                                                  |
| Prioritize findings                        | [Review queue](docs/review-priorities.md) · [Health checks](docs/repository-health.md)               |
| Explore contributor practices and outcomes | [Contributor evidence](docs/contributors.md)                                                         |
| Compare teams, projects or workloads       | [Role reports](docs/evidence.md) · [Portfolios](docs/portfolios.md)                                  |
| Check a report against Git                 | [Verify a report](docs/cli.md#verify-a-report)                                                       |
| Configure a local model or replay a PR     | [Configuration](docs/configuration.md) · [Replay](examples/replay/README.md)                         |
| Examine exports or preview titles          | [Saved results](docs/cli.md#explore-the-knowledge-base) · [Rewrite](docs/cli.md#preview-and-rewrite) |

## Licensing

Commit Fit is free for [personal, noncommercial use](LICENSE). Use by or for a company, team or other organization, including evaluation, requires a separate written license. To ask about one, see [support](SUPPORT.md).

## Build from source

Use the pnpm version in [package.json](package.json). From the workspace root run

```sh
pnpm install --frozen-lockfile
pnpm build
node apps/cli/dist/index.js scan --provider offline --limit 100
```

**Check** · `pnpm check` runs build, formatting, types, lint and per-file coverage. See [browser checks](docs/development.md#playwright-dashboard-checks), [CI](.github/workflows/README.md) and [packaging](docs/distribution.md).

## Community

[Contributing](CONTRIBUTING.md) · [Conduct](CODE_OF_CONDUCT.md) · [Support](SUPPORT.md) · [Security](SECURITY.md) · [Agent guide](llm.txt) · [Package map](packages/README.md) · [Documentation](docs/README.md)

Copyright © 2026 Robert Lindley.
