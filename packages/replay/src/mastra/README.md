# Replay runtime

## Purpose

Manage the Mastra runtime, agents, trial tools, evaluators and workflow composition.

## Structure

- [agents/](agents/README.md) Use a Mastra harness session to implement the task on a trial-local file map.
- [scorers/](scorers/README.md) Measure acceptance and reference agreement as separate Mastra evaluation scores.
- [tools/](tools/README.md) Expose a scoped read and write interface for the active replay session.
- [workflows/](workflows/README.md) Organize replay processes by task and keep workflow-specific steps with their composition.
- [index.ts](index.ts) Own the runtime lifecycle for one replay task.

## Expectations

Each task owns its runtime. Each variant starts with fresh files. Shut down after completion and release partial resources on initialization failure.

## Example

Create a runtime with `await createReplayRuntime(context)`, await `runtime.run("baseline")`, then await `runtime.shutdown()` in a `finally` block.
