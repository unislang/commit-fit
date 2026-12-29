# Main branch rules

## Purpose

Define the merge policy and match it to the workflow.

## Structure

[main.json](main.json) targets `refs/heads/main`. It blocks deletion and force pushes, and requires a pull request and an up-to-date **CI gate** from GitHub Actions. [ci.yml](../workflows/ci.yml) produces that result.

## Expectations

This configuration is active on GitHub as ruleset 30754050. Keep this file and the active ruleset in step. Keep the bypass list empty. Changing repository visibility, billing or enforcement requires explicit authorization.

## Example

Inspect with `gh api repos/unislang/commit-fit/rules/branches/main`. See [activation instructions](../../docs/quality-gates.md#protecting-main).

**Check from root** · `pnpm test:docs`
