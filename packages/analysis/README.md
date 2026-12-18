# Repository analysis

## Purpose

Turn Git records and optional review evidence into classified changes, historical inventory, contributor signals and health checks.

## Structure

- [Package manifest](package.json) defines dependencies and build targets.
- [src/](src/README.md) Compute per-change measurements and aggregate them using the scanned revision graph.

## Expectations

Preserve caller-owned input. Return explicit missing observations when a source is unavailable. Keep process creation and credentials in adapters.

## Example

Call `analyze(patch)` for one change, then `compile(commits)` on parent-first history to resolve corrective links.
