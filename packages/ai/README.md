# AI provider adapters

## Purpose

Connect the patch reviewer and replay harness to AI SDK chat models.

## Structure

[Provider adapter](src/README.md) → [review agent](src/mastra/agents/README.md). [Replay](../replay/README.md) shares the model factory.

## Expectations

Keep offline scans independent of provider imports. Use named profiles and injected factories. The [CLI](../../apps/cli/src/config.ts) resolves overrides.

## Example

Add a loopback provider fixture. Confirm an unavailable model fails before any report is published. [Profile examples](../../docs/configuration.md#local-ai).

**Check from root** · `pnpm exec vitest run packages/ai`
