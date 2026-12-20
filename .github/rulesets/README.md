# Main branch rules

## Purpose

Define the merge policy and match it to the workflow.

## Structure

[main.json](main.json) targets `refs/heads/main`. It requests a pull request and an up-to-date **CI gate** from GitHub Actions. [ci.yml](../workflows/ci.yml) produces that result.

## Expectations

This is a proposed configuration. Verify active rules separately. Keep the bypass list empty. Changing repository visibility, billing or enforcement requires explicit authorization.

## Example

Inspect with `gh api repos/unislang/commit-fit/rules/branches/main`. A 403 leaves enforcement unverified. See [activation instructions](../../docs/quality-gates.md#protecting-main).

**Check from root** · `pnpm test:docs`
