# Commit Fit

Explore Git history in an offline dashboard. Follow a review finding from a trend to a commit, file and line range.

[Agent guide](llm.txt) · [Documentation](docs/README.md) · [Package map](packages/README.md) · [Dashboard preview](examples/dashboard-overview.png) · [Live dashboard of this repository](https://unislang.github.io/commit-fit/)

## Quick start

Use Git and Node.js 22.13+. Download and unzip **commit-fit** from a successful [main build](https://github.com/unislang/commit-fit/actions/workflows/ci.yml). Run from the download directory.

```sh
npm install --global --offline --omit=optional ./commit-fit-1.0.0.tgz
commit-fit --repo ../my-project scan --limit 100
commit-fit query --priorities
```

Open `.commit-fit/index.html`. The scan reads committed history and needs no login. Use a different `--out` for each repository and reuse it for queries. Keep reports private.

```mermaid
flowchart LR
  G[Git history] --> A[Analyze changes]
  A --> R[Rank findings]
  R --> V[Explore dashboard]
  R --> E[Export JSON and CSV]
```

## Choose a task

| Goal                                       | Start here                                                                                           |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| Follow a trend or inspect a large commit   | [Dashboard](docs/dashboard.md) · [Change log](docs/changes.md)                                       |
| Trace a change across packages and tests   | [Change impact](docs/change-impact.md)                                                               |
| Understand the repository grade            | [A–F rubric and evidence](docs/repository-grade.md)                                                  |
| Prioritize findings                        | [Review queue](docs/review-priorities.md) · [Health checks](docs/repository-health.md)               |
| Explore contributor practices and outcomes | [Contributor evidence](docs/contributors.md)                                                         |
| Compare teams, projects or workloads       | [Role reports](docs/evidence.md) · [Portfolios](docs/portfolios.md)                                  |
| Configure a local model or replay a PR     | [Configuration](docs/configuration.md) · [Replay](examples/replay/README.md)                         |
| Examine exports or preview titles          | [Saved results](docs/cli.md#explore-the-knowledge-base) · [Rewrite](docs/cli.md#preview-and-rewrite) |

## Run from source

Use the pnpm version in [package.json](package.json). From the workspace root run

```sh
pnpm install --frozen-lockfile
pnpm build
node apps/cli/dist/index.js scan --provider offline --limit 100
```

**Check** · `pnpm check` runs build, formatting, types, lint and per-file coverage. See [browser checks](docs/development.md#playwright-dashboard-checks), [CI](.github/workflows/README.md) and [packaging](docs/distribution.md).

## Community

[Contributing](CONTRIBUTING.md) · [Conduct](CODE_OF_CONDUCT.md) · [Support](SUPPORT.md) · [Security](SECURITY.md) · [Agent guide](AGENTS.md)

## License

Copyright © 2026 Robert Lindley. [Personal, noncommercial use](LICENSE) is permitted. Corporate, enterprise and other organizational use requires a separate written license.
