# CLI packaging

## Purpose

Assemble an executable ESM entry point and copy the standalone dashboard template.

## Structure

- [build.ts](build.ts) Bundle the CLI entry point and make the output executable.

## Expectations

Build workspace dependencies before the CLI. Keep declared dependencies external to the bundle and place the template beside the entry point.

## Example

Run `pnpm --dir apps/cli build` after a workspace build. Verify `node apps/cli/dist/index.js --help` from the root.
