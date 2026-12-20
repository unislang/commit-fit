# Compare guidance on a historical change

## Purpose

Prepare controlled baseline and candidate instructions against one local PR fixture.

## Structure

[experiment.json](experiment.json) assigns `CLAMP-1` to `clamp.cjs` with read-only `check.cjs`. Both trials use the [baseline](before/README.md). Only the candidate adds [extra instructions](after/README.md).

## Expectations

The guidance lists are ordered. Change one variable at a time. Keep the PR head hidden from the agent and inspect acceptance before comparing costs.

## Example

Follow the [fixture procedure](../../docs/replay.md). The separate `pnpm test:replay` integration suite uses a loopback model and requires Docker with `node:24` cached.

**Check from root** · `pnpm exec vitest run packages/replay/src/manifest.test.ts`
