# Commit Fit

**See how your codebase got the way it is, one commit at a time.**

[![CI](https://github.com/unislang/commit-fit/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/unislang/commit-fit/actions/workflows/ci.yml)
[![Self-scan](https://github.com/unislang/commit-fit/actions/workflows/self-scan.yml/badge.svg?branch=main)](https://github.com/unislang/commit-fit/actions/workflows/self-scan.yml)

Commit Fit reads your Git history on your own machine and turns it into one offline dashboard. It shows where complexity grew, which changes deserve a second look, and the commit, file and line range behind every trend.

[**Live demo: this repository, scanned by itself →**](https://unislang.github.io/commit-fit/)

[![Commit Fit repository overview](examples/dashboard-overview.png)](https://unislang.github.io/commit-fit/)

## Why Commit Fit

- **Local first.** Scans run offline against committed history. There is no account and no upload, and source code never leaves your machine. AI review is optional and can use a local model.
- **Numbers you can check.** `commit-fit verify` recomputes the dashboard's totals from Git and reports any difference. This repository's own dashboard is scanned and verified after every merge, before it is published.
- **Code health, not just activity.** Structural patterns, cyclomatic complexity and review signals are measured for every change, so each trend points to the code that caused it.
- **One file to share.** The dashboard is a standalone HTML file, with JSON and CSV exports beside it. It works without a server.

## What you get

| Capability                    | What it answers                                                                                                                                           |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Repository grade**          | Is the codebase getting better or worse? An A–F grade with its evidence and confidence. [Rubric](docs/repository-grade.md)                                |
| **Review queue**              | Which recent changes most deserve a reviewer's time, ranked by priority. [Review priorities](docs/review-priorities.md)                                   |
| **Structural patterns**       | Long methods, long parameter lists, nested loops and conditionals, large switches, else-if cascades and missing documentation. [Changes](docs/changes.md) |
| **Activity map and timeline** | Where change concentrates by folder, author or month, and how that moves over time. [Dashboard](docs/dashboard.md)                                        |
| **Change impact**             | Which packages and tests a change reaches. [Change impact](docs/change-impact.md)                                                                         |
| **Health checks**             | CI, dependency and repository hygiene signals. [Health](docs/repository-health.md)                                                                        |
| **Team and portfolio views**  | Practices and outcomes across contributors, projects and many repositories. [Contributors](docs/contributors.md) · [Portfolios](docs/portfolios.md)       |

### Languages

| Language                            | Parser                                        |
| ----------------------------------- | --------------------------------------------- |
| JavaScript, TypeScript, JSX and TSX | Babel                                         |
| Python and Go                       | [tree-sitter](https://tree-sitter.github.io/) |

Each pattern is defined once in a language-neutral form, so every new grammar supports all of them.

## How it works

```mermaid
flowchart LR
  G[Git history] --> A[Analyze each change]
  A --> R[Rank findings]
  R --> V[Offline dashboard]
  R --> E[JSON and CSV exports]
  G --> C[verify against Git]
  V --> C
```

1. **Read.** Commits, diffs and file history come straight from your local clone, and your branch stays where it is.
2. **Analyze.** Each change is parsed, measured against the structural patterns and classified by type, scope and risk.
3. **Rank.** Findings feed the review queue, the grade, health checks and trends, and each one keeps a link to its evidence.
4. **Share.** One HTML dashboard and its exports, which `verify` can check against Git.

## Quick start

You need Git and Node.js 22.13 or later. Download and unzip **commit-fit** from a successful [main build](https://github.com/unislang/commit-fit/actions/workflows/ci.yml), then run these commands from the download folder.

```sh
npm install --global --offline --omit=optional ./commit-fit-1.0.0.tgz
commit-fit --repo ../my-project scan --limit 100
commit-fit --repo ../my-project verify
commit-fit query --priorities
```

Open `.commit-fit/index.html`. Use a different `--out` folder for each repository, and pass the same one to later queries. Reports contain author names and emails from your history, so share them only where that history is already visible.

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

Commit Fit is free for [personal, noncommercial use](LICENSE). Use by or for a company, team or other organization, including evaluation, requires a separate written license. To ask about one, see [Support](SUPPORT.md).

## Repository layout

Each folder has a README with its contents, responsibilities and checks.

| Folder                                           | Responsibility                                                                                    |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| [apps](apps/README.md)                           | Executable entry points. The `commit-fit` CLI, its commands, caching and packaging.               |
| [packages](packages/README.md)                   | Workspace libraries: domain contracts, Git access, analysis, reporting, dashboard, AI and replay. |
| [docs](docs/README.md)                           | User and engineering guides, one authoritative page per feature.                                  |
| [examples](examples/README.md)                   | Synthetic configuration, dependency evidence, dashboard screenshots, the demo and replay tasks.   |
| [scripts](scripts/README.md)                     | Workspace checks across package boundaries, demo generation and release notices.                  |
| [.github/workflows](.github/workflows/README.md) | CI, the merge gate and the self-scan that publishes the live demo.                                |
| [.github/rulesets](.github/rulesets/README.md)   | The main branch merge policy, kept in step with GitHub.                                           |
| [.husky](.husky/README.md)                       | The Git pre-commit hook that formats and lints staged files.                                      |

## Build from source

Use the pnpm version pinned in [package.json](package.json). From the workspace root, run:

```sh
pnpm install --frozen-lockfile
pnpm build
node apps/cli/dist/index.js scan --provider offline --limit 100
```

`pnpm check` runs the build, formatting, type, lint, dead-code, duplication and per-file coverage checks. See also [browser checks](docs/development.md#playwright-dashboard-checks), [CI](.github/workflows/README.md) and [packaging](docs/distribution.md).

## Community

[Contributing](CONTRIBUTING.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [Support](SUPPORT.md) · [Security](SECURITY.md) · [Agent guide](llm.txt) · [Documentation](docs/README.md)

Copyright © 2026 Robert Lindley.
