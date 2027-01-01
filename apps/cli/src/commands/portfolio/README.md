# Portfolio command

## Purpose

Register `portfolio <manifest>`, which scans the local repositories listed in a JSON manifest and publishes one portfolio.

## Structure

[Registration](command.ts) → [portfolio runner](../../portfolio-runner.ts) · [barrel](index.ts) · [shared scan limits](../scan-limits.ts) · [JSON input](../../json-file.ts)

## Expectations

Validate the manifest strictly before scanning. Resolve repository paths from the manifest's directory, not the working directory. Never open a GitHub session here. Remote portfolios belong to [github scan](../github/scan/README.md).

## Example

`portfolio list/repos.json` with `{ "repositories": [{ "name": "local/widget", "path": "../sample" }] }` scans `sample` beside the `list` folder. An empty `repositories` array is rejected.

**Check from root** · `pnpm exec vitest run apps/cli/src/commands/portfolio apps/cli/src/commands/scan-limits.test.ts`
