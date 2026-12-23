# Inference boundary

## Purpose

Resolve the chat transport independently of the agent that consumes it.

## Structure

[model-provider.ts](model-provider.ts) resolves the transport. [mastra](mastra/README.md) consumes it. [index.ts](index.ts) defines the public API.

## Expectations

Permit HTTP only on loopback. Require explicit permission for remote HTTPS, reject redirects and read credentials from the selected environment variable.

## Example

When adding an endpoint option, cover missing credentials, redirects and successful local requests with [provider tests](model-provider.test.ts).

**Check from root** · `pnpm exec vitest run packages/ai/src/model-provider.test.ts`
