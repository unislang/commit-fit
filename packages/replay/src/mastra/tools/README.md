# Trial file tools

## Purpose

Expose a scoped read and write interface for the active replay session.

## Structure

[trial-files.ts](trial-files.ts) exposes operations to the [implementation agent](../agents/README.md). Check [path restrictions](trial-files.test.ts) first.

## Expectations

Read only from the trial snapshot. Restrict writes to editable paths. Keep host files, shell access and the reference outside the tool boundary.

## Example

Give the agent a writable module and a read-only fixture. Verify an attempted fixture edit leaves both original values intact.

**Check from root** · `pnpm exec vitest run packages/replay/src/mastra/tools/trial-files.test.ts`
