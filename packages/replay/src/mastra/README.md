# Replay runtime

## Purpose

Manage the Mastra runtime, agents, trial tools, evaluators and workflow composition.

## Structure

[index.ts](index.ts) registers [workflows](workflows/README.md). The [agent](agents/README.md) calls [file tools](tools/README.md). [Scorers](scorers/README.md) assess results.

## Expectations

Create one runtime per task and a fresh trial for each variant. Release resources on both initialization and run failures.

## Example

Call `runtime.run("baseline")` and `runtime.run("candidate")` independently, then `await runtime.shutdown()` in `finally`.

**Check from root** · `pnpm exec vitest run packages/replay/src/mastra/index.test.ts`
