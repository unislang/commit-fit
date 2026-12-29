# Commit Fit

## Purpose

Explore where code changes, which paths need review and what evidence supports each finding. Local scans require Git and Node.js 22.13+.

## Structure

[Install and scan](../README.md#quick-start) · [Dashboard preview](../examples/dashboard-overview.png) · [Change impact](../docs/change-impact.md) · [All guides](../docs/README.md) · [Agent instructions](../llm.txt)

```mermaid
flowchart LR
  G[Git history] --> C[Commit Fit]
  C --> D[Offline dashboard]
  C --> E[JSON and CSV]
  C --> I[Dependency graph]
```

For automation changes start with [workflow jobs](workflows/README.md) or [merge requirements](rulesets/README.md).

## Expectations

Keep the **CI gate** check name aligned with the branch ruleset. Confirm enforcement in GitHub settings. A passing check alone cannot enforce a merge policy.

## Example

From the [source build](../README.md#build-from-source), run these commands in the workspace root. Open `.commit-fit/index.html` for the dashboard.

```sh
node apps/cli/dist/index.js scan --limit 100
node apps/cli/dist/index.js impact 0059eb0 --mermaid
```

**Check from root** · `pnpm check`

Copyright © 2026 Robert Lindley. [Personal use terms](../LICENSE) apply. Organizational use requires written permission.
