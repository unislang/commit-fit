# Applications

## Purpose

Locate the executable entry points that turn workspace libraries into user-facing commands.

## Structure

- [cli/](cli/README.md) Scan local Git history, inspect reports, compare repositories, preview rewrites and run replay experiments.

## Expectations

Keep orchestration in the application. Put reusable measurements, schemas and rendering in packages so other entry points can share them.

## Example

From the workspace root, run `pnpm build` and `node apps/cli/dist/index.js --help`.
