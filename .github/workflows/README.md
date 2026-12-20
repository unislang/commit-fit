# Continuous integration

## Purpose

Run portable builds and tests, then report one stable merge check.

## Structure

[ci.yml](ci.yml) runs on pushes to main, PRs targeting main, merge groups and manual dispatch.

```mermaid
flowchart LR
  V[Windows and Linux · Node 22 and 24] --> G[CI gate]
  I[Browser · performance · mutation] --> G
```

## Expectations

Keep read-only permissions, pinned actions and frozen installs. A new required job needs both a dependency and a success check in `gate`. Coordinate check names with [branch rules](../rulesets/README.md).

## Example

For packaging changes, inspect the **commit-fit** archive and checksum from a successful Ubuntu Node 24 main push. See [additional suites](../../docs/quality-gates.md).

**Check from root** · `pnpm check`
