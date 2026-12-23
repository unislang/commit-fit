# Implementation agent

## Purpose

Use a Mastra harness session to implement the task on a trial-local file map.

## Structure

[implementer.ts](implementer.ts) owns the controller and event collection. [Trial tools](../tools/README.md) provide scoped edits.

## Expectations

Use a new session per trial. Record calls, usage and failures. Unsubscribe listeners and destroy the controller on every exit path.

## Example

Inject a model that stops mid-task. Check completion, partial usage and cleanup in [lifecycle tests](implementer.test.ts).

**Check from root** · `pnpm exec vitest run packages/replay/src/mastra/agents/implementer.test.ts`
