# Inference boundary

## Purpose

Resolve the chat transport independently of the agent that consumes it.

## Structure

- [mastra/](mastra/README.md) Host the repository review agent used during history scanning.
- [index.ts](index.ts) Expose the patch reviewer and injectable model factory.
- [model-provider.ts](model-provider.ts) Adapt OpenAI-compatible local inference services to the AI SDK.

## Expectations

Preserve URL validation and reject redirects before any patch reaches an unintended endpoint. Exercise new providers with deterministic fixtures and check missing credentials.

## Example

Inject a test factory into `reviewer(options, factory)` or run `pnpm exec vitest run packages/ai` from the root.
