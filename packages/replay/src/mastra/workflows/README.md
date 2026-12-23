# Composed workflows

## Purpose

Organize replay processes by task and keep workflow-specific steps with their composition.

## Structure

[PR replay](pr-replay/README.md) defines the page. The [composition compiler](../../../../composition/src/README.md) resolves field bindings.

## Expectations

Keep execution services in the trusted host. Define reusable paragraphs before the pages that refer to them. Validate external inputs at the boundary.

## Example

Trace `edits` into `check-solution` and verify both `passed` and `referenceMatch` reach the page.

**Check from root** · `pnpm exec vitest run packages/replay/src/mastra/workflows/pr-replay/workflow.test.ts`
