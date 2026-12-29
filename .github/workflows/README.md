# Continuous integration

## Purpose

Run portable builds and tests, then report one stable merge check. Scan this repository's own history after each merge.

## Structure

[ci.yml](ci.yml) runs on pushes to main, PRs targeting main, merge groups and manual dispatch.

```mermaid
flowchart LR
  V[Windows and Linux · Node 22 and 24] --> G[CI gate]
  I[Browser · performance · mutation] --> G
```

[self-scan.yml](self-scan.yml) runs on pushes to main, manual dispatch and PRs that change it. It scans the full history offline, runs `verify` against Git and saves the dashboard as the **commit-fit-self-report** artifact for 30 days. On main it then publishes the dashboard to [GitHub Pages](https://unislang.github.io/commit-fit/). A verify difference fails the run before anything is published. It is not a merge check. Only the deploy job may write to Pages.

## Expectations

Keep read-only permissions, pinned actions and frozen installs. A new required job needs both a dependency and a success check in `gate`. Coordinate check names with [branch rules](../rulesets/README.md).

## Example

For packaging changes, inspect the **commit-fit** archive and checksum from a successful Ubuntu Node 24 main push. See [additional suites](../../docs/quality-gates.md).

**Check from root** · `pnpm check`
