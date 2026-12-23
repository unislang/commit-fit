# Git repository adapter

## Purpose

Expose local Git history reads and controlled title-only rewriting to application code.

## Structure

[Source guide](src/README.md) · [public adapter](src/index.ts) · [title preview](../../docs/cli.md#preview-and-rewrite).

## Expectations

Use pinned Git objects and preserve the original branch. A title rewrite requires a complete matching history. Branch creation is opt-in.

## Example

Use a temporary repository with a merge. Confirm preview leaves refs unchanged and the rewritten tree IDs and parent order match the originals.

**Check from root** · `pnpm exec vitest run packages/git`
