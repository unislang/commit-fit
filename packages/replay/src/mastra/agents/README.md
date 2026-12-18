# Implementation agent

## Purpose

Use a Mastra harness session to implement the task on a trial-local file map.

## Structure

- [implementer.ts](implementer.ts) Run one instrumented Mastra harness session against trial-only file tools.

## Expectations

Expose only trial file tools. Record model requests, tool calls, failures and usage. Unsubscribe event listeners and destroy the controller even when the agent fails.

## Example

Run `pnpm exec vitest run packages/replay/src/mastra/agents` from the root to exercise lifecycle and usage reporting without a live model.
