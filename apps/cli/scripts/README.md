# CLI packaging

## Purpose

Assemble an executable ESM entry point and copy the standalone dashboard template.

## Structure

- [build.ts](build.ts) Bundle the CLI entry point and make the output executable.

## Expectations

Build workspace dependencies before the CLI. The offline commands and dashboard include their dependencies. Bundle only the named entry points and keep AI providers and Mastra external. A release manifest in `dist/package` at the workspace root lists the emitted files. Check the actual archive using the [isolated install test](../../../scripts/distribution.test.ts).

## Example

Run `pnpm package:cli` at the workspace root and inspect the versioned archive and SHA-256 file in `dist/`.
