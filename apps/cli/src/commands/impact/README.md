# Impact command

## Purpose

Register `impact [commit]`, which traces JS/TS dependents and test evidence for a Git ID and defaults to HEAD.

## Structure

[Registration](command.ts) → `@commit-fit/analysis` and `@commit-fit/git` · [barrel](index.ts) · [view](../../impact-view.ts) · [integration suite](command.integration.test.ts)

## Expectations

Read sources from pinned Git objects, never from the worktree. Use `CoverageStatus` for coverage decisions and report line evidence only when the coverage commit matches. Keep graph syntax in the view. Send diagnostics to the logger so `--json` stays parseable.

## Example

`impact --file src/a.ts --json` emits every path from the changed file to its dependents with resolution details. [Change impact guide](../../../../../docs/change-impact.md).

**Check from root** · `pnpm exec vitest run apps/cli/src/commands/impact`
