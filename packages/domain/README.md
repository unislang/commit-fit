# Shared domain contracts

## Purpose

Define the data exchanged by analysis, replay, CLI reports and browser views.

## Structure

- [Package manifest](package.json) defines dependencies and build targets.
- [src/](src/README.md) Centralize configuration, report shapes, grouping and search semantics.

## Expectations

Keep this layer independent of repository, network and browser effects. Validate boundary data with Zod. Preserve read compatibility for existing report versions or define an explicit migration.

## Example

Use `settingsSchema.parse({})` to obtain defaults and `reportSchema.parse(value)` before consuming untrusted report JSON.
