# Compose Mastra workflows

## Purpose

Describe validated sequences of native steps and earlier workflows.

## Structure

[Compiler](src/README.md) · [definition examples](../../docs/composition.md) · [replay plan](../replay/src/mastra/workflows/pr-replay/workflow.ts).

**Word** (one step) → **Paragraph** (words) → **Page** (workflows and steps) → **Story** (composite workflows).

## Expectations

Only the host provides executable blocks. Keep definitions serializable. Resolve prior declarations in order and bind ambiguous fields explicitly.

## Example

`check-solution` shares edits between comparison and verification, then returns `referenceMatch` and `passed` to the page.

**Check from root** · `pnpm exec vitest run packages/composition`
