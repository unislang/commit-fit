# Mastra review integration

## Purpose

Host the repository review agent used during history scanning.

## Structure

[Agents](agents/README.md) use the [model factory](../model-provider.ts). The separate [replay runtime](../../../replay/src/mastra/README.md) owns implementation tools.

## Expectations

Keep scan prompts and the structured output contract together. Preserve the tool-free reviewer.

## Example

Trace a new review field from the [response contract](../../../domain/src/report.ts) through `reviewer` to the analysis stage.

**Check from root** · `pnpm exec vitest run packages/ai/src/mastra`
