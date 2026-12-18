# Commit Fit CLI

## Purpose

Scan local Git history, inspect reports, compare repositories, preview rewrites and run replay experiments.

## Structure

- [Package manifest](package.json) defines dependencies and build targets.
- [scripts/](scripts/README.md) Assemble an executable ESM entry point and copy the standalone dashboard template.
- [src/](src/README.md) Coordinate local and remote input, optional inference, report generation and checkpoint persistence.

## Expectations

The compiled command starts in `dist/index.js`. Run `pnpm build` from the workspace root after changing a dependency. Keep output outside the scanned source tree when sharing a report.

## Example

Run `node apps/cli/dist/index.js --repo ../service --out ./reports/service scan --limit 50 --provider offline` from the workspace root.
